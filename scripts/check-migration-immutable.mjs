#!/usr/bin/env node
/**
 * Fail when applied migration files are modified, deleted, renamed, or reordered backward.
 * New files (status A) are allowed unless their version is lower than the highest on BASE.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBaseRef } from './check-sql-table-grants.mjs';

const repoRoot =
  process.env.REALMS_REPO_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS_PREFIX = 'supabase/migrations/';

/** @param {string} rel */
function migrationVersion(rel) {
  const base = path.basename(rel);
  const m = /^(\d{14})_/.exec(base);
  return m ? m[1] : null;
}

/** @param {string} baseRef */
function highestMigrationVersionOnRef(baseRef) {
  let listing;
  try {
    listing = execFileSync('git', ['ls-tree', '-r', '--name-only', baseRef, MIGRATIONS_PREFIX], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
  } catch {
    return null;
  }
  let max = null;
  for (const line of listing.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.endsWith('.sql')) continue;
    const v = migrationVersion(trimmed);
    if (v && (!max || v > max)) max = v;
  }
  return max;
}

/** @param {NodeJS.ProcessEnv} env */
function readGithubEvent(env) {
  const eventPath = env.GITHUB_EVENT_PATH;
  if (!eventPath) return null;
  try {
    return JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  } catch {
    return null;
  }
}

function shouldSkipPush(env, event) {
  if (env.CHECK_MIGRATION_IMMUTABLE_SKIP === '1') return true;
  const eventName = env.GITHUB_EVENT_NAME || '';
  if (eventName !== 'push') return false;
  const before = event?.before;
  if (typeof before === 'string' && /^0+$/.test(before)) return true;
  return false;
}

function main() {
  const env = process.env;
  const event = readGithubEvent(env);
  if (shouldSkipPush(env, event)) {
    console.log(
      'check-migration-immutable: skip (initial push or CHECK_MIGRATION_IMMUTABLE_SKIP).',
    );
    return;
  }

  const baseRef = resolveBaseRef(env, event);
  if (!baseRef) {
    const eventName = env.GITHUB_EVENT_NAME;
    if (eventName === 'push' || eventName === 'pull_request') {
      console.error(
        'check-migration-immutable: no base ref (pull_request uses pull_request.base.sha; push uses event.before).',
      );
      process.exit(2);
    }
    console.log('check-migration-immutable: skip (no merge base).');
    return;
  }

  const diffOut = execFileSync(
    'git',
    ['diff', '--name-status', '--diff-filter=MDRT', `${baseRef}...HEAD`, '--', MIGRATIONS_PREFIX],
    { cwd: repoRoot, encoding: 'utf8' },
  );

  const changedLines = diffOut
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (changedLines.length) {
    process.stderr.write(diffOut);
    if (!diffOut.endsWith('\n')) process.stderr.write('\n');
    process.exit(1);
  }

  const addedOut = execFileSync(
    'git',
    ['diff', '--name-status', '--diff-filter=A', `${baseRef}...HEAD`, '--', MIGRATIONS_PREFIX],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  const baseMax = highestMigrationVersionOnRef(baseRef);
  for (const line of addedOut.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    const rel = parts[parts.length - 1];
    const v = migrationVersion(rel);
    if (baseMax && v && v < baseMax) {
      console.error(
        `check-migration-immutable: new migration ${rel} version ${v} is lower than highest on base (${baseMax}).`,
      );
      process.exit(1);
    }
  }

  console.log(`check-migration-immutable: OK (${baseRef}...HEAD, ${MIGRATIONS_PREFIX}).`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}

export { highestMigrationVersionOnRef, migrationVersion, shouldSkipPush };
