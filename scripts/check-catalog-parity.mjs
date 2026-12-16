#!/usr/bin/env node
/**
 * Compare the local catalog to scripts/fixtures/catalog-expected-2026-12-15.json.
 *
 *   node scripts/check-catalog-parity.mjs
 *   node scripts/check-catalog-parity.mjs --actual <normalized.json>
 *   node scripts/check-catalog-parity.mjs --live <raw-catalog.json>
 *
 * In scope: public and private objects, the 4 storage buckets and their
 * storage.objects policies, supabase_realtime membership for the 5 public
 * tables, the ensure_rls event trigger, and default ACLs for the postgres
 * role in public and private. Everything else is printed as info and does
 * not fail the check.
 *
 * The default database is the local Supabase DB_URL from `supabase status`.
 * This script does not read DIRECT_URL or DATABASE_URL.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPECTED_SECTIONS, normalizeCatalog } from './lib/catalog-expected.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultExpected = path.join(
  repoRoot,
  'scripts',
  'fixtures',
  'catalog-expected-2026-12-15.json',
);
const catalogSql = path.join(repoRoot, 'scripts', 'sql', 'acl-catalog.sql');

const ROW_KEYS = {
  buckets: ['id'],
  columns: ['schema', 'table', 'name'],
  column_acl: ['schema', 'table', 'column', 'grantee', 'privilege'],
  constraints: ['schema', 'object', 'name'],
  default_acl: ['role', 'schema', 'objtype', 'grantee', 'privilege'],
  ensure_rls: ['name'],
  enum_labels: ['schema', 'enum_name', 'label'],
  indexes: ['schema', 'name'],
  policies: ['schema', 'table', 'name'],
  realtime_tables: ['table'],
  relation_acl: ['schema', 'name', 'kind', 'grantee', 'privilege'],
  relations: ['schema', 'name', 'kind'],
  routine_acl: ['schema', 'name', 'identity_args', 'grantee', 'privilege'],
  routines: ['schema', 'name', 'identity_args'],
  schema_acl: ['schema', 'grantee', 'privilege'],
  schemas: ['name'],
  sequence_owners: ['schema', 'sequence'],
  sequences: ['schema', 'name'],
  triggers: ['schema', 'table', 'name'],
  types: ['schema', 'name'],
};

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {Record<string, string | boolean>} */
  const out = { expected: defaultExpected };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--expected' || arg === '--actual' || arg === '--live') {
      out[arg.slice(2)] = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  if (out.actual && out.live) throw new Error('pass only one of --actual or --live');
  return out;
}

/** @param {string} file */
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** @param {string} dbUrl */
function loadDatabase(dbUrl) {
  const res = spawnSync(
    'psql',
    [dbUrl, '-q', '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-f', catalogSql],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (res.status !== 0) throw new Error(`catalog query failed:\n${res.stderr || res.stdout}`);
  const parsed = JSON.parse((res.stdout ?? '').trim());
  if (!parsed || typeof parsed !== 'object')
    throw new Error('catalog query did not return an object');
  return parsed;
}

function localDbUrl() {
  if (process.env.CATALOG_DB_URL) return process.env.CATALOG_DB_URL;
  const res = spawnSync('supabase', ['status', '-o', 'env'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (res.status !== 0) throw new Error(`supabase status failed:\n${res.stderr || res.stdout}`);
  const line = (res.stdout ?? '').split('\n').find((row) => row.startsWith('DB_URL='));
  if (!line) throw new Error('supabase status did not print DB_URL');
  return line.slice('DB_URL='.length).replace(/^"|"$/g, '');
}

/** @param {string} section @param {Record<string, unknown>} item */
function rowId(section, item) {
  const keys = ROW_KEYS[section];
  if (!keys) throw new Error(`no row key for ${section}`);
  return keys.map((key) => `${key}=${item[key] ?? ''}`).join(' ');
}

/**
 * @param {Record<string, unknown>} expected
 * @param {Record<string, unknown>} actual
 */
function diffExpected(expected, actual) {
  /** @type {Array<Record<string, unknown>>} */
  const diffs = [];
  for (const section of EXPECTED_SECTIONS) {
    const expRows = expected[section];
    const actRows = actual[section];
    if (!Array.isArray(expRows) || !Array.isArray(actRows)) {
      diffs.push({
        section,
        kind: 'shape',
        id: section,
        prod: expRows ?? null,
        local: actRows ?? null,
      });
      continue;
    }
    /** @type {Map<string, Record<string, unknown>>} */
    const expMap = new Map();
    /** @type {Map<string, Record<string, unknown>>} */
    const actMap = new Map();
    for (const [label, rows, map] of [
      ['prod', expRows, expMap],
      ['local', actRows, actMap],
    ]) {
      for (const item of rows) {
        const id = rowId(section, item);
        if (map.has(id)) {
          diffs.push({ section, kind: 'duplicate', id: `${label} ${id}`, prod: item, local: item });
        }
        map.set(id, item);
      }
    }
    for (const id of new Set([...expMap.keys(), ...actMap.keys()])) {
      const prod = expMap.get(id) ?? null;
      const local = actMap.get(id) ?? null;
      if (prod && local && JSON.stringify(prod) === JSON.stringify(local)) continue;
      diffs.push({
        section,
        kind: !prod ? 'extra' : !local ? 'missing' : 'changed',
        id,
        prod,
        local,
      });
    }
  }
  return diffs;
}

/** @param {Record<string, unknown>} raw */
function outOfScopeLines(raw) {
  /** @type {string[]} */
  const lines = [];
  for (const item of Array.isArray(raw.extensions) ? raw.extensions : []) {
    if (item.extname === 'supabase_vault')
      lines.push(`info extension supabase_vault ${item.extversion}`);
  }
  const iceberg = (Array.isArray(raw.relations) ? raw.relations : [])
    .filter((item) => item.schema === 'storage' && String(item.name).includes('iceberg'))
    .map((item) => `${item.schema}.${item.name}`);
  lines.push(`info storage.iceberg_*: ${iceberg.length ? iceberg.join(', ') : 'none'}`);
  const functionsSchema = (Array.isArray(raw.default_acl) ? raw.default_acl : []).filter(
    (item) => item.schema === 'supabase_functions',
  );
  lines.push(`info supabase_functions default ACL rows: ${functionsSchema.length}`);
  const pubs = Array.isArray(raw.publication_defs) ? raw.publication_defs : [];
  const messages = pubs.some((item) => item.pubname === 'supabase_realtime_messages_publication');
  lines.push(`info supabase_realtime_messages_publication: ${messages ? 'present' : 'absent'}`);
  const otherPubs = pubs
    .map((item) => item.pubname)
    .filter(
      (name) => name !== 'supabase_realtime' && name !== 'supabase_realtime_messages_publication',
    );
  if (otherPubs.length) lines.push(`info other publications: ${otherPubs.join(', ')}`);
  const events = (Array.isArray(raw.event_triggers) ? raw.event_triggers : [])
    .map((item) => item.evtname)
    .filter((name) => name !== 'ensure_rls');
  lines.push(`info platform event triggers: ${events.length ? events.join(', ') : 'none'}`);
  if (raw.internal_trigger_count_excluded != null) {
    lines.push(`info internal triggers: ${raw.internal_trigger_count_excluded}`);
  }
  return lines;
}

/** @param {Record<string, unknown>} state @param {string} label */
function printSummary(state, label) {
  const relations = state.relations ?? [];
  const tables = relations.filter((item) => item.schema === 'public' && item.kind === 'r');
  const routines = state.routines ?? [];
  const publicExec = new Set(
    (state.routine_acl ?? [])
      .filter(
        (item) =>
          item.schema === 'public' && item.grantee === 'PUBLIC' && item.privilege === 'EXECUTE',
      )
      .map((item) => `${item.name}(${item.identity_args})`),
  );
  const policies = state.policies ?? [];
  console.log(
    `${label}: public tables ${tables.length}, rls enabled ${tables.filter((item) => item.rls_enabled).length}, forced ${tables.filter((item) => item.rls_forced).length}`,
  );
  console.log(
    `${label}: functions ${routines.length} (public ${routines.filter((item) => item.schema === 'public').length}, private ${routines.filter((item) => item.schema === 'private').length}), hashes ${routines.filter((item) => item.body_hash).length}, public PUBLIC EXECUTE ${publicExec.size}`,
  );
  console.log(
    `${label}: policies ${policies.length} (public ${policies.filter((item) => item.schema === 'public').length}, storage.objects ${policies.filter((item) => item.schema === 'storage').length}), triggers ${state.triggers.length}, indexes ${state.indexes.length}, constraints ${state.constraints.length}, columns ${state.columns.length}`,
  );
  console.log(
    `${label}: relation acl ${state.relation_acl.length}, column acl ${state.column_acl.length}, default acl ${state.default_acl.length}, buckets ${state.buckets.length}, realtime tables ${state.realtime_tables.length}, ensure_rls ${state.ensure_rls.length}`,
  );
}

/** @param {Record<string, unknown>} diff */
function formatDiff(diff) {
  const item = diff.local ?? diff.prod;
  if (!item || diff.kind === 'shape' || diff.kind === 'duplicate') {
    return `${diff.kind} ${diff.section ?? ''} ${diff.id}`;
  }
  if (
    diff.section === 'relation_acl' ||
    diff.section === 'column_acl' ||
    diff.section === 'routine_acl' ||
    diff.section === 'schema_acl' ||
    diff.section === 'default_acl'
  ) {
    const object = item.name ?? item.table ?? item.column ?? item.schema;
    return `${diff.kind} ${diff.section} ${item.schema}.${object} grantee=${item.grantee} privilege=${item.privilege}`;
  }
  if (diff.section === 'routines') {
    const prodHash = diff.prod?.body_hash ?? '(none)';
    const localHash = diff.local?.body_hash ?? '(none)';
    return `${diff.kind} routines ${item.schema}.${item.name}(${item.identity_args}) body_hash prod=${prodHash} local=${localHash}`;
  }
  if (diff.section === 'policies') {
    const fields = ['qual_hash', 'check_hash'].filter(
      (key) => JSON.stringify(diff.prod?.[key]) !== JSON.stringify(diff.local?.[key]),
    );
    const note = fields
      .map(
        (key) =>
          `${key} prod=${diff.prod?.[key] ?? '(none)'} local=${diff.local?.[key] ?? '(none)'}`,
      )
      .join(' ');
    return `${diff.kind} policies ${item.schema}.${item.table} ${item.name}${note ? ` ${note}` : ''}`;
  }
  if (diff.section === 'relations') {
    return `${diff.kind} relations ${item.schema}.${item.name} rls_enabled=${item.rls_enabled}`;
  }
  return `${diff.kind} ${diff.section} ${diff.id}`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const expected = readJson(args.expected);
  /** @type {Record<string, unknown> | null} */
  let raw = null;
  /** @type {Record<string, unknown>} */
  let actual;
  if (args.actual) {
    actual = readJson(args.actual);
  } else if (args.live) {
    raw = readJson(args.live);
    actual = normalizeCatalog(raw);
  } else {
    raw = loadDatabase(localDbUrl());
    actual = normalizeCatalog(raw);
  }
  printSummary(expected, 'expected');
  printSummary(actual, 'actual');
  if (raw) {
    console.log('out of scope:');
    for (const line of outOfScopeLines(raw)) console.log(`  ${line}`);
  } else {
    console.log('out of scope: fixture compare, platform catalog not loaded');
  }
  const diffs = diffExpected(expected, actual);
  console.log(`in-scope differences: ${diffs.length}`);
  if (diffs.length) {
    console.error(`catalog parity failed: ${diffs.length} in-scope difference(s)`);
    for (const diff of diffs.slice(0, 40)) console.error(`  ${formatDiff(diff)}`);
    if (diffs.length > 40) console.error(`  ... ${diffs.length - 40} more`);
    process.exit(1);
  }
  console.log('catalog parity ok');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
