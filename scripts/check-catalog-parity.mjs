#!/usr/bin/env node
/**
 * Compare a database catalog (or a fixture directory) to the Dec 15 prod export.
 *
 *   node scripts/check-catalog-parity.mjs
 *   node scripts/check-catalog-parity.mjs --fixture <expected-dir> --actual <dir>
 *   node scripts/check-catalog-parity.mjs --stamp-function-hashes
 *
 * The default database is the local Supabase DB_URL from `supabase status`.
 * This script does not read DIRECT_URL or DATABASE_URL.
 *
 * Exit 1 on any difference that is not named in scripts/fixtures/platform-exceptions.json.
 * An exception matches one row only: section, schema, object, prod value and local value.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultFixture = path.join(repoRoot, 'scripts', 'fixtures', 'prod-catalog-2026-12-15');
const defaultExceptions = path.join(repoRoot, 'scripts', 'fixtures', 'platform-exceptions.json');
const catalogSql = path.join(repoRoot, 'scripts', 'sql', 'acl-catalog.sql');

const SECTION_FILES = {
  schemas: '01_schemas_and_schema_acl.json',
  schema_acl_exploded: '01_schemas_and_schema_acl.json',
  default_acl: '02_default_acl.json',
  default_acl_exploded: '02_default_acl.json',
  relations: '03_relations.json',
  relation_acl_exploded: '04_relation_acl_exploded.json',
  role_table_grants: '05_role_table_grants.json',
  column_acl_exploded: '06_column_privileges.json',
  information_schema_column_privileges: '06_column_privileges.json',
  routines: '07_routines.json',
  routine_acl_exploded: '08_routine_privileges.json',
  information_schema_routine_privileges: '08_routine_privileges.json',
  rls_flags: '09_rls_flags.json',
  policies: '10_policies.json',
  buckets: '11_storage_buckets.json',
  sequences: '12_sequences.json',
  sequence_ownership: '12_sequences.json',
  sequence_backed_columns: '12_sequences.json',
  sequence_acl_exploded: '12_sequences.json',
  views: '13_views.json',
  triggers: '14_triggers_and_event_triggers.json',
  internal_trigger_count_excluded: '14_triggers_and_event_triggers.json',
  event_triggers: '14_triggers_and_event_triggers.json',
  extensions: '15_extensions.json',
  types: '16_types_and_enums.json',
  enum_labels: '16_types_and_enums.json',
  domains: '16_types_and_enums.json',
  indexes: '17_indexes.json',
  constraints: '18_constraints.json',
  columns: '19_columns.json',
  publication_defs: '20_publications.json',
  publication_tables: '20_publications.json',
};

const ROW_KEYS = {
  schemas: ['nspname'],
  schema_acl_exploded: ['nspname', 'grantee', 'privilege_type'],
  default_acl: ['role', 'schema', 'objtype'],
  default_acl_exploded: ['role', 'schema', 'objtype', 'grantee', 'privilege_type'],
  relations: ['schema', 'name', 'kind'],
  relation_acl_exploded: ['schema', 'name', 'kind', 'grantee', 'privilege_type'],
  role_table_grants: ['table_schema', 'table_name', 'grantor', 'grantee', 'privilege_type'],
  column_acl_exploded: ['schema', 'table_name', 'column_name', 'grantee', 'privilege_type'],
  information_schema_column_privileges: [
    'table_schema',
    'table_name',
    'column_name',
    'grantor',
    'grantee',
    'privilege_type',
  ],
  routines: ['schema', 'name', 'identity_args'],
  routine_acl_exploded: ['schema', 'name', 'identity_args', 'grantee', 'privilege_type'],
  information_schema_routine_privileges: [
    'routine_schema',
    'specific_name',
    'grantee',
    'privilege_type',
  ],
  rls_flags: ['schema', 'name'],
  policies: ['schemaname', 'tablename', 'policyname'],
  buckets: ['id'],
  sequences: ['schema', 'name'],
  sequence_ownership: ['schema', 'sequence'],
  sequence_backed_columns: ['table_schema', 'table_name', 'column_name'],
  sequence_acl_exploded: ['schema', 'name', 'kind', 'grantee', 'privilege_type'],
  views: ['schema', 'name'],
  triggers: ['schema', 'table_name', 'trigger_name'],
  event_triggers: ['evtname'],
  extensions: ['extname'],
  types: ['schema', 'name'],
  enum_labels: ['schema', 'enum_name', 'label'],
  domains: ['schema', 'name'],
  indexes: ['schema', 'index_name'],
  constraints: ['schema', 'on_object', 'constraint_name'],
  columns: ['schema', 'table_name', 'column_name'],
  publication_defs: ['pubname'],
  publication_tables: ['pubname', 'schemaname', 'tablename'],
};

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {Record<string, string | boolean>} */
  const out = { fixture: defaultFixture, exceptions: defaultExceptions };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--stamp-function-hashes') out.stamp = true;
    else if (arg === '--fixture' || arg === '--actual' || arg === '--exceptions') {
      out[arg.slice(2)] = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  return out;
}

/** @param {unknown} value */
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = stable(value[key]);
    return out;
  }
  return value;
}

/** @param {unknown} value */
function canonical(value) {
  return JSON.stringify(stable(value));
}

/** @param {string} dir */
function loadFixtureDir(dir) {
  /** @type {Record<string, unknown>} */
  const catalog = {};
  const loaded = new Map();
  for (const [section, file] of Object.entries(SECTION_FILES)) {
    if (!loaded.has(file)) {
      loaded.set(file, JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
    }
    const json = loaded.get(file);
    if (!(section in json)) throw new Error(`${file} is missing ${section}`);
    catalog[section] = json[section];
  }
  return catalog;
}

/** @param {string} dbUrl */
function loadDatabase(dbUrl) {
  const res = spawnSync(
    'psql',
    [dbUrl, '-q', '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-f', catalogSql],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (res.status !== 0) {
    throw new Error(`catalog query failed:\n${res.stderr || res.stdout}`);
  }
  const text = (res.stdout ?? '').trim();
  const parsed = JSON.parse(text);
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
  if (res.status !== 0) {
    throw new Error(`supabase status failed:\n${res.stderr || res.stdout}`);
  }
  const line = (res.stdout ?? '').split('\n').find((row) => row.startsWith('DB_URL='));
  if (!line) throw new Error('supabase status did not print DB_URL');
  return line.slice('DB_URL='.length).replace(/^"|"$/g, '');
}

/**
 * @param {string} section
 * @param {Record<string, unknown>} row
 */
function rowId(section, row) {
  const keys = ROW_KEYS[section];
  if (!keys) throw new Error(`no row key for ${section}`);
  return keys.map((key) => `${key}=${row[key] ?? ''}`).join(' ');
}

/**
 * @param {string} section
 * @param {Record<string, unknown> | null} row
 */
function rowPlace(section, row) {
  if (!row) return { schema: null, object: null };
  if (section === 'event_triggers') return { schema: null, object: String(row.evtname) };
  if (section === 'extensions')
    return { schema: String(row.schema ?? ''), object: String(row.extname) };
  if (section === 'publication_defs') return { schema: null, object: String(row.pubname) };
  if (section === 'publication_tables') {
    return { schema: String(row.schemaname), object: `${row.pubname}.${row.tablename}` };
  }
  if (section === 'buckets') return { schema: 'storage', object: String(row.id) };
  if (section === 'routines' || section === 'routine_acl_exploded') {
    return { schema: String(row.schema), object: `${row.name}(${row.identity_args})` };
  }
  const schema =
    row.schema ?? row.nspname ?? row.table_schema ?? row.schemaname ?? row.routine_schema ?? null;
  const object =
    row.name ??
    row.table_name ??
    row.tablename ??
    row.index_name ??
    row.constraint_name ??
    row.sequence ??
    row.id ??
    null;
  return {
    schema: schema == null ? null : String(schema),
    object: object == null ? null : String(object),
  };
}

/**
 * @param {Record<string, unknown>} expected
 * @param {Record<string, unknown>} actual
 * @param {Array<Record<string, unknown>>} exceptions
 */
function diffCatalog(expected, actual, exceptions) {
  /** @type {Array<Record<string, unknown>>} */
  const diffs = [];
  for (const section of Object.keys(SECTION_FILES)) {
    if (section === 'internal_trigger_count_excluded') {
      const prod = Number(expected[section]);
      const local = Number(actual[section]);
      if (prod !== local) {
        diffs.push({
          section,
          schema: null,
          object: 'internal_trigger_count_excluded',
          id: 'internal_trigger_count_excluded',
          prod,
          local,
          kind: 'changed',
        });
      }
      continue;
    }
    const expRows = expected[section];
    const actRows = actual[section];
    if (!Array.isArray(expRows) || !Array.isArray(actRows)) {
      diffs.push({
        section,
        schema: null,
        object: section,
        id: section,
        prod: expRows ?? null,
        local: actRows ?? null,
        kind: 'shape',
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
      for (const row of rows) {
        const id = rowId(section, row);
        if (map.has(id)) {
          diffs.push({
            section,
            schema: null,
            object: id,
            id: `${label} duplicate ${id}`,
            prod: label === 'prod' ? row : null,
            local: label === 'local' ? row : null,
            kind: 'duplicate',
          });
        }
        map.set(id, row);
      }
    }
    const ids = new Set([...expMap.keys(), ...actMap.keys()]);
    for (const id of ids) {
      const prod = expMap.get(id) ?? null;
      const local = actMap.get(id) ?? null;
      if (prod && local && canonical(prod) === canonical(local)) continue;
      const place = rowPlace(section, prod ?? local);
      diffs.push({
        section,
        schema: place.schema,
        object: place.object,
        id,
        prod,
        local,
        kind: !prod ? 'extra' : !local ? 'missing' : 'changed',
      });
    }
  }

  /** @type {typeof diffs} */
  const unexplained = [];
  /** @type {Set<number>} */
  const used = new Set();
  for (const diff of diffs) {
    const index = exceptions.findIndex(
      (ex, i) =>
        !used.has(i) &&
        ex.section === diff.section &&
        (ex.schema ?? null) === (diff.schema ?? null) &&
        ex.object === diff.object &&
        canonical(ex.prod) === canonical(diff.prod) &&
        canonical(ex.local) === canonical(diff.local),
    );
    if (index === -1) unexplained.push(diff);
    else used.add(index);
  }
  const unused = exceptions.filter((_, i) => !used.has(i));
  return { diffs, unexplained, unused };
}

/** @param {Record<string, unknown>} catalog @param {string} label */
function printCounts(catalog, label) {
  const rows = (section) => (Array.isArray(catalog[section]) ? catalog[section] : []);
  const relations = rows('relations');
  const publicTables = relations.filter((row) => row.schema === 'public' && row.kind === 'r');
  const rls = rows('rls_flags').filter((row) => row.schema === 'public');
  const routines = rows('routines');
  const publicExec = routines.filter(
    (row) => row.schema === 'public' && typeof row.acl === 'string' && /(^|[,{])=X\//.test(row.acl),
  );
  const policies = rows('policies');
  const triggers = rows('triggers');
  const relationAcl = rows('relation_acl_exploded');
  const indexes = rows('indexes');
  const constraints = rows('constraints');
  const columns = rows('columns');
  const pubs = rows('publication_tables').filter(
    (row) => row.pubname === 'supabase_realtime' && row.schemaname === 'public',
  );
  const lines = [
    `${label}: public tables ${publicTables.length}, rls enabled ${rls.filter((row) => row.rls_enabled).length}, forced ${rls.filter((row) => row.rls_forced).length}`,
    `${label}: storage tables ${relations.filter((row) => row.schema === 'storage' && (row.kind === 'r' || row.kind === 'p')).length}, relations ${relations.length}, views ${rows('views').length}`,
    `${label}: sequences ${rows('sequences').length}, functions ${routines.length} (public ${routines.filter((row) => row.schema === 'public').length}, private ${routines.filter((row) => row.schema === 'private').length}), public PUBLIC EXECUTE ${publicExec.length}`,
    `${label}: policies ${policies.length} (public ${policies.filter((row) => row.schemaname === 'public').length}, storage.objects ${policies.filter((row) => row.schemaname === 'storage' && row.tablename === 'objects').length})`,
    `${label}: triggers ${triggers.length} (public ${triggers.filter((row) => row.schema === 'public').length}, storage ${triggers.filter((row) => row.schema === 'storage').length}), event triggers ${rows('event_triggers').length}, default acl ${rows('default_acl').length}`,
    `${label}: relation acl ${relationAcl.length} (public ${relationAcl.filter((row) => row.schema === 'public').length}, storage ${relationAcl.filter((row) => row.schema === 'storage').length}), column acl ${rows('column_acl_exploded').length}, function hashes ${routines.filter((row) => row.body_hash).length}`,
    `${label}: buckets ${rows('buckets').length}, realtime public tables ${pubs.length}, extensions ${rows('extensions').length}, enum labels ${rows('enum_labels').length}`,
    `${label}: indexes ${indexes.length} (public ${indexes.filter((row) => row.schema === 'public').length}, storage ${indexes.filter((row) => row.schema === 'storage').length}), constraints ${constraints.length} (public ${constraints.filter((row) => row.schema === 'public').length}), public columns ${columns.filter((row) => row.schema === 'public').length}`,
  ];
  for (const line of lines) console.log(line);
}

/** @param {Record<string, unknown>} diff */
function formatDiff(diff) {
  const where = [diff.section, diff.schema, diff.object].filter(Boolean).join(' ');
  if (
    diff.section === 'relation_acl_exploded' ||
    diff.section === 'sequence_acl_exploded' ||
    diff.section === 'routine_acl_exploded' ||
    diff.section === 'column_acl_exploded'
  ) {
    const row = diff.local ?? diff.prod;
    const object = row?.name ?? row?.table_name;
    return `${diff.kind} ${diff.section} ${row?.schema}.${object} grantee=${row?.grantee} privilege=${row?.privilege_type}`;
  }
  if (diff.section === 'routines') {
    const prodHash = diff.prod?.body_hash ?? '';
    const localHash = diff.local?.body_hash ?? '';
    const hashNote =
      prodHash !== localHash
        ? ` body_hash prod=${prodHash || '(none)'} local=${localHash || '(none)'}`
        : '';
    return `${diff.kind} ${where}${hashNote}`;
  }
  return `${diff.kind} ${where} id=${diff.id}`;
}

function loadExceptions(file) {
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed)) throw new Error(`${file} must be a JSON array`);
  return parsed;
}

function stampHashes(dbUrl, fixtureDir) {
  const live = loadDatabase(dbUrl);
  const file = path.join(fixtureDir, '07_routines.json');
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const byId = new Map(
    live.routines.map((row) => [`${row.schema}.${row.name}(${row.identity_args})`, row.body_hash]),
  );
  if (byId.size !== 49)
    throw new Error(`expected 49 function hashes from the database, found ${byId.size}`);
  for (const row of json.routines) {
    const id = `${row.schema}.${row.name}(${row.identity_args})`;
    const hash = byId.get(id);
    if (!hash) throw new Error(`no local hash for ${id}`);
    row.body_hash = hash;
  }
  fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
  console.log(`stamped 49 function body hashes into ${path.relative(repoRoot, file)}`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.stamp) {
    stampHashes(localDbUrl(), args.fixture);
    return;
  }
  const expected = loadFixtureDir(args.fixture);
  const actual = args.actual ? loadFixtureDir(args.actual) : loadDatabase(localDbUrl());
  printCounts(expected, 'expected');
  printCounts(actual, 'actual');
  const exceptions = loadExceptions(args.exceptions);
  const { unexplained, unused } = diffCatalog(expected, actual, exceptions);
  if (unused.length) {
    console.error(
      `platform-exceptions.json has ${unused.length} entry(s) that do not match a current difference:`,
    );
    for (const ex of unused)
      console.error(`  unused ${ex.section} ${ex.schema ?? ''} ${ex.object}`);
  }
  if (unexplained.length || unused.length) {
    const bySection = new Map();
    for (const diff of unexplained)
      bySection.set(diff.section, (bySection.get(diff.section) ?? 0) + 1);
    console.error(`catalog parity failed: ${unexplained.length} unexplained difference(s)`);
    for (const [section, count] of [...bySection.entries()].sort((a, b) => b[1] - a[1])) {
      console.error(`  section ${section}: ${count}`);
    }
    const named = unexplained.filter(
      (diff) =>
        diff.section === 'relation_acl_exploded' ||
        diff.section === 'column_acl_exploded' ||
        diff.section === 'routine_acl_exploded' ||
        diff.section === 'routines',
    );
    const rest = unexplained.filter((diff) => !named.includes(diff));
    for (const diff of named) console.error(`  ${formatDiff(diff)}`);
    for (const diff of rest.slice(0, 20)) console.error(`  ${formatDiff(diff)}`);
    if (rest.length > 20) console.error(`  ... ${rest.length - 20} more`);
    process.exit(1);
  }
  console.log(`catalog parity ok (${exceptions.length} named platform exception(s))`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
