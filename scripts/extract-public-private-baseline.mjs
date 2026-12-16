#!/usr/bin/env node
/**
 * Build the first baseline migration (20261216…_baseline.sql) from the Dec 1
 * pg_dump, keeping public and private objects only.
 *
 * The Dec 1 pg_dump is not in the tree. Pass it with --dump after retrieving
 * the file from git commit 47902823 (historical schema snapshot path).
 *
 *   node scripts/extract-public-private-baseline.mjs --dump dump.sql --export <catalog dir>
 *
 * Re-verify the export: cd into the export folder, then
 *   sha256sum -c <repo>/scripts/fixtures/catalog-export-2026-12-15.sha256
 *
 * Platform schemas stay with the local Supabase image. GRANT, REVOKE,
 * ALTER DEFAULT PRIVILEGES, event triggers and publications are not copied:
 * grants and ensure_rls are the grants migration; buckets, storage policies
 * and realtime membership are the storage migration.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrationProvenance, REVERIFY_EXPORT } from './lib/catalog-export-manifest.mjs';
import { splitSqlStatements, statementBody, stripPgDumpNoise } from './lib/pg-dump-statements.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outPath = path.join(repoRoot, 'supabase', 'migrations', `20261216${'000000'}_baseline.sql`);

function arg(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? '' : process.argv[index + 1] || '';
}

const dumpPath = arg('--dump');
const exportDir = arg('--export');
if (!dumpPath || !exportDir) {
  console.error(
    'Usage: node scripts/extract-public-private-baseline.mjs --dump <dump.sql> --export <catalog dir>\n' +
      'Supply a Dec 1 pg_dump from git commit 47902823 (not committed in this repo).\n' +
      REVERIFY_EXPORT,
  );
  process.exit(1);
}

const KEEP_SCHEMAS = new Set(['public', 'private']);

const SCHEMA_RULES = [
  [/^CREATE SCHEMA (?:IF NOT EXISTS )?("?[A-Za-z_][A-Za-z0-9_]*"?)/i, 1],
  [/^CREATE (?:UNIQUE )?INDEX \S+ ON (?:ONLY )?("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^ALTER INDEX (?:IF EXISTS )?("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^CREATE TABLE (?:IF NOT EXISTS )?(?:ONLY )?("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^CREATE SEQUENCE (?:IF NOT EXISTS )?("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^ALTER SEQUENCE (?:IF EXISTS )?("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^ALTER TABLE (?:ONLY )?(?:IF EXISTS )?("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^CREATE (?:OR REPLACE )?FUNCTION ("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^CREATE TYPE ("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^ALTER TYPE ("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^CREATE POLICY (?:"[^"]+"|\S+) ON (?:ONLY )?("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^CREATE TRIGGER \S+ [\s\S]*?\bON\s+("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [/^COMMENT ON COLUMN ("?[A-Za-z_][A-Za-z0-9_]*"?)\./i, 1],
  [
    /^COMMENT ON (?:TABLE|VIEW|SEQUENCE|INDEX|TYPE|FUNCTION|TRIGGER|CONSTRAINT|POLICY) ("?[A-Za-z_][A-Za-z0-9_]*"?)\./i,
    1,
  ],
  [/^COMMENT ON SCHEMA ("?[A-Za-z_][A-Za-z0-9_]*"?)/i, 1],
];

/** @param {string} ident */
function unquote(ident) {
  return ident.startsWith('"') ? ident.slice(1, -1).replace(/""/g, '"') : ident;
}

/**
 * @param {string} body
 * @returns {'keep' | 'skip' | 'unknown'}
 */
function classify(body) {
  if (!body) return 'skip';
  if (/^\\(un)?restrict\b/.test(body)) return 'skip';
  if (/^ALTER DEFAULT PRIVILEGES\b/i.test(body)) return 'skip';
  if (/^(GRANT|REVOKE)\b/i.test(body)) return 'skip';
  if (/^CREATE EXTENSION\b/i.test(body)) return 'skip';
  if (/^COMMENT ON EXTENSION\b/i.test(body)) return 'skip';
  if (/^CREATE PUBLICATION\b/i.test(body)) return 'skip';
  if (/^ALTER PUBLICATION\b/i.test(body)) return 'skip';
  if (/^CREATE EVENT TRIGGER\b/i.test(body)) return 'skip';
  if (/^SET\b/i.test(body)) return 'skip';
  if (/^SELECT pg_catalog\.set_config\b/i.test(body)) return 'skip';

  const flat = body.replace(/\s+/g, ' ');
  for (const [re, group] of SCHEMA_RULES) {
    const match = re.exec(flat);
    if (!match) continue;
    const schema = unquote(match[group]);
    if (schema === 'public' && /^CREATE SCHEMA\b/i.test(flat)) return 'skip';
    return KEEP_SCHEMAS.has(schema) ? 'keep' : 'skip';
  }
  return 'unknown';
}

const raw = fs.readFileSync(dumpPath, 'utf8');
const statements = splitSqlStatements(stripPgDumpNoise(raw));
/** @type {string[]} */
const kept = [];
/** @type {string[]} */
const unknown = [];
/** @type {Record<string, number>} */
const counts = {};

for (const stmt of statements) {
  const body = statementBody(stmt);
  const decision = classify(body);
  const kind = body.split(/\s+/).slice(0, 2).join(' ');
  if (decision === 'unknown') unknown.push(body.split('\n')[0].slice(0, 200));
  if (decision !== 'keep') continue;
  counts[kind] = (counts[kind] ?? 0) + 1;
  kept.push(stmt.endsWith(';') ? stmt : `${stmt};`);
}

if (unknown.length) {
  console.error(`extract-public-private-baseline: ${unknown.length} unclassified statement(s):`);
  for (const line of unknown.slice(0, 30)) console.error(`  ${line}`);
  process.exit(1);
}

const header = `-- Public and private schema extracted from the Dec 1 pg_dump.
-- Dump path supplied via --dump (Dec 1 pg_dump from commit 47902823).
${migrationProvenance(dumpPath, exportDir, repoRoot)}
-- The local Supabase image already owns auth, storage, realtime, extensions and vault.
-- GRANT, REVOKE and default-privilege statements are not copied.
-- Privileges and ensure_rls: 20261216000100_grants.sql.
-- Buckets, storage.objects policies and supabase_realtime membership: 20261216000101_storage.sql.

SET check_function_bodies = false;
`;

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${header}\n${kept.join('\n\n')}\n`);
console.log(`wrote ${path.relative(repoRoot, outPath)} (${kept.length} statements)`);
for (const [kind, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(n).padStart(4)} ${kind}`);
}
