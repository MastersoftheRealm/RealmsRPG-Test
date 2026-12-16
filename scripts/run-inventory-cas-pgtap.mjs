#!/usr/bin/env node
/**
 * Local/CI: pgTAP for inventory CAS (branch must pass; pinned negatives must fail).
 * When REALMS_SUPABASE_STACK_READY=1, assumes supabase is running and db was reset already.
 */
import { spawnSync } from 'node:child_process';
import { runSyncWithBoundedRetry } from './lib/bounded-retry.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateMasterLwwNegativeOutput,
  validatePreFixCasAnonExecuteNegativeOutput,
} from './lib/inventory-cas-pgtap-harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MASTER_NEGATIVE_TEST = 'sql/tests/inventory_cas_pgtap_master_negative.sql';
const RELATIONAL_TEST = 'sql/tests/inventory_cas_pgtap_relational.sql';
const ANON_EXECUTE_GATE_TEST = 'sql/tests/inventory_cas_pgtap_anon_execute_gate.sql';
const ROLE_PRIVILEGES_TEST = 'sql/tests/inventory_cas_pgtap_role_privileges.sql';
const LWW_FIXTURE = 'sql/tests/fixtures/patch_character_relational_bff60f4e.sql';
const PGTAP_USER_PROFILES_FIXTURE = 'sql/tests/fixtures/pgtap_inventory_cas_user_profiles.sql';

const PREF_FIX_ANON_GRANTS_SQL = [
  'GRANT EXECUTE ON FUNCTION public.apply_character_inventory_patch(text, text, jsonb) TO anon',
  'GRANT EXECUTE ON FUNCTION public.inventory_patch_bucket_category(text) TO anon',
  'GRANT EXECUTE ON FUNCTION public.inventory_patch_field_clear(jsonb, text) TO anon',
  'GRANT EXECUTE ON FUNCTION public.inventory_row_cas_snapshot(public.character_inventory) TO anon',
].join(';\n');

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  });
  if (res.status !== 0) {
    const err = new Error(`${cmd} ${args.join(' ')} failed (${res.status})`);
    err.stdout = res.stdout;
    err.stderr = res.stderr;
    throw err;
  }
  return res.stdout;
}

function psqlSql(dbUrl, sql) {
  run('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-c', sql]);
}

function ensurePgtap(dbUrl) {
  psqlSql(
    dbUrl,
    [
      'CREATE SCHEMA IF NOT EXISTS extensions',
      'CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions',
      'SET search_path TO public, extensions, pg_catalog',
    ].join('; '),
  );
}

function pgtapFails(combined) {
  return (
    /^not ok /m.test(combined) ||
    /# Looks like you failed/i.test(combined) ||
    /# Looks like you planned \d+ tests but/i.test(combined)
  );
}

function pgtap(dbUrl, relTestFile = 'sql/tests/inventory_cas_pgtap_test.sql', preambleSql = '') {
  const testFile = path.join(root, relTestFile).replace(/\\/g, '/');
  const profilesFixture = path.join(root, PGTAP_USER_PROFILES_FIXTURE).replace(/\\/g, '/');
  const tmp = path.join(root, '.tmp-inventory-cas-pgtap.sql');
  const script = [
    'SET search_path TO public, extensions, pg_catalog;',
    `\\i ${profilesFixture}`,
    preambleSql.trim(),
    `\\i ${testFile}`,
  ]
    .filter(Boolean)
    .join('\n');
  fs.writeFileSync(tmp, script);
  let res;
  try {
    res = spawnSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-f', tmp], {
      cwd: root,
      encoding: 'utf8',
    });
  } finally {
    fs.unlinkSync(tmp);
  }
  const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  const tapFailed = pgtapFails(combined);
  const status = res.status !== 0 ? res.status : tapFailed ? 1 : 0;
  return { ...res, status, combined };
}

function harnessExit(message) {
  console.error(message);
  process.exit(2);
}

function dbUrlFromSupabase() {
  const out = run('supabase', ['status', '-o', 'env']);
  const line = out.split('\n').find((l) => l.startsWith('DB_URL='));
  if (!line) throw new Error('supabase status missing DB_URL');
  return line.slice('DB_URL='.length).replace(/^"|"$/g, '');
}

const SUPABASE_START_ARGS = [
  'start',
  '-x',
  'imgproxy',
  '-x',
  'logflare',
  '-x',
  'vector',
  '--ignore-health-check',
];

function supabaseDatabaseRunning() {
  const res = spawnSync('supabase', ['status', '-o', 'json'], {
    cwd: root,
    encoding: 'utf8',
  });
  if ((res.status ?? 1) !== 0) return false;
  try {
    const data = JSON.parse(res.stdout || '{}');
    return Boolean(data?.DB_URL || data?.db_url);
  } catch {
    return false;
  }
}

function startSupabase() {
  if (process.env.REALMS_SUPABASE_STACK_READY === '1' && supabaseDatabaseRunning()) {
    console.log('inventory-cas-pgtap: reusing running local Supabase stack.');
    return;
  }
  runSyncWithBoundedRetry({
    maxAttempts: 3,
    backoffMs: [4000, 8000],
    label: 'supabase start',
    log: (msg) => console.error(msg),
    attempt: () =>
      spawnSync('supabase', SUPABASE_START_ARGS, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    isSuccess: (res) => (res.status ?? 1) === 0,
  });
}

function runPreFixCasAnonExecuteNegative(dbUrl) {
  const preamble = ['BEGIN', PREF_FIX_ANON_GRANTS_SQL].join(';\n') + ';';
  const res = pgtap(dbUrl, ANON_EXECUTE_GATE_TEST, preamble);
  if ((res.status ?? 1) === 0) {
    return { type: 'unexpected_pass' };
  }
  const validation = validatePreFixCasAnonExecuteNegativeOutput(res.combined);
  if (!validation.ok) {
    return { type: 'harness', error: validation.error };
  }
  return { type: 'negative_ok' };
}

function runPreCasLwwNegative(dbUrl) {
  const fixturePath = path.join(root, LWW_FIXTURE).replace(/\\/g, '/');
  // Keep the bff60f4e CREATE OR REPLACE inside the test transaction so ROLLBACK
  // restores the migration patch_character_relational for later positive legs.
  const preamble = `BEGIN;\n\\i ${fixturePath}`;
  const res = pgtap(dbUrl, MASTER_NEGATIVE_TEST, preamble);
  if ((res.status ?? 1) === 0) {
    return { type: 'unexpected_pass' };
  }
  const validation = validateMasterLwwNegativeOutput(res.combined);
  if (!validation.ok) {
    return { type: 'harness', error: validation.error };
  }
  return { type: 'negative_ok' };
}

function runBranchPositive(dbUrl) {
  let res = pgtap(dbUrl, ANON_EXECUTE_GATE_TEST);
  if ((res.status ?? 1) !== 0) return res.status ?? 1;
  res = pgtap(dbUrl, ROLE_PRIVILEGES_TEST);
  if ((res.status ?? 1) !== 0) return res.status ?? 1;
  res = pgtap(dbUrl);
  if ((res.status ?? 1) !== 0) return res.status ?? 1;
  res = pgtap(dbUrl, RELATIONAL_TEST);
  return res.status ?? 1;
}

function main() {
  startSupabase();
  const dbUrl = dbUrlFromSupabase();
  ensurePgtap(dbUrl);

  if (process.env.REALMS_SUPABASE_STACK_READY !== '1') {
    run('supabase', ['db', 'reset']);
    ensurePgtap(dbUrl);
  }

  const preFixGate = runPreFixCasAnonExecuteNegative(dbUrl);
  if (preFixGate.type === 'unexpected_pass') {
    console.error('Expected anon execute gate to fail with simulated pre-fix GRANTs; it passed.');
    process.exit(2);
  }
  if (preFixGate.type === 'harness') {
    harnessExit(preFixGate.error);
  }
  console.log('inventory-cas-pgtap: pre-fix CAS anon execute gate failed as expected.');

  const lwwNegative = runPreCasLwwNegative(dbUrl);
  if (lwwNegative.type === 'unexpected_pass') {
    console.error('Expected LWW pgTAP to fail with bff60f4e fixture; it passed.');
    process.exit(2);
  }
  if (lwwNegative.type === 'harness') {
    harnessExit(lwwNegative.error);
  }
  console.log('inventory-cas-pgtap: pre-#607 LWW baseline (bff60f4e fixture) failed as expected.');

  const positive = runBranchPositive(dbUrl);
  if (positive !== 0) process.exit(positive);
  console.log('inventory-cas-pgtap: branch + relational OK');
}

main();
