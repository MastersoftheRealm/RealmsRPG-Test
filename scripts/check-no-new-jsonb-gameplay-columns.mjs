#!/usr/bin/env node
/**
 * Fail when a newly added supabase/migrations/*.sql file introduces json/jsonb columns
 * on public gameplay tables (default-deny except six non-gameplay tables).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedFilesDiffArgs, resolveBaseRef } from './check-sql-table-grants.mjs';
import { checkMigrationSql } from './lib/jsonb-gameplay-check-engine.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS_PREFIX = 'supabase/migrations/';

export { checkMigrationSql };
export {
  NON_GAMEPLAY_PUBLIC_TABLES,
  isGameplayPublicTable,
  checkMigrationSql as checkMigrationSqlPure,
} from './lib/jsonb-gameplay-check-engine.mjs';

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

/** @param {string} baseRef */
function listNewMigrationFiles(baseRef) {
  const out = execFileSync(
    'git',
    ['diff', '--name-status', '--diff-filter=A', `${baseRef}...HEAD`, '--', MIGRATIONS_PREFIX],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  /** @type {string[]} */
  const paths = [];
  for (const line of out.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    const rel = parts[parts.length - 1];
    if (rel.endsWith('.sql')) paths.push(rel.replace(/\\/g, '/'));
  }
  return paths;
}

/**
 * @param {string[]} newMigrationRelPaths
 * @returns {{ file: string, reason: string, statement: string }[]}
 */
export function findJsonbGameplayViolations(newMigrationRelPaths) {
  /** @type {{ file: string, reason: string, statement: string }[]} */
  const violations = [];
  for (const rel of newMigrationRelPaths) {
    if (!rel.startsWith(MIGRATIONS_PREFIX) || !rel.endsWith('.sql')) continue;
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) continue;
    const sql = fs.readFileSync(abs, 'utf8');
    for (const issue of checkMigrationSql(sql, rel)) {
      violations.push({
        file: rel,
        reason: issue.reason,
        statement: issue.statement,
      });
    }
  }
  return violations;
}

function main() {
  const env = process.env;
  const event = readGithubEvent(env);
  const baseRef = resolveBaseRef(env, event);
  if (!baseRef) {
    const eventName = env.GITHUB_EVENT_NAME;
    if (eventName === 'push' || eventName === 'pull_request') {
      console.error(
        'check-no-new-jsonb-gameplay-columns: no base ref (pull_request uses pull_request.base.sha; push uses event.before).',
      );
      process.exit(2);
    }
    console.log('check-no-new-jsonb-gameplay-columns: skip (no merge base).');
    return;
  }

  try {
    changedFilesDiffArgs(baseRef);
  } catch (err) {
    console.error(String(err));
    process.exit(2);
  }

  const newFiles = listNewMigrationFiles(baseRef);
  const violations = findJsonbGameplayViolations(newFiles);

  if (!violations.length) {
    console.log(
      `check-no-new-jsonb-gameplay-columns: OK (${newFiles.length} new migration(s) vs ${baseRef}).`,
    );
    return;
  }

  console.error(
    'check-no-new-jsonb-gameplay-columns: json/jsonb on gameplay tables is blocked in new migrations:\n',
  );
  for (const v of violations) {
    console.error(`  ${v.file}: ${v.reason}`);
    if (v.statement) console.error(`    context: ${v.statement.slice(0, 200)}`);
  }
  console.error(
    '\nNon-gameplay allowlist: admin_role_audit, codex_change_logs, realms_images, realms_image_categories, usernames, user_profiles · Docs: sql/README.md',
  );
  process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
