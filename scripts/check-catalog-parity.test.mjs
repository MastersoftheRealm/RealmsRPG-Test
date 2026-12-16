import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'check-catalog-parity.mjs');
const fixture = path.join(repoRoot, 'scripts', 'fixtures', 'catalog-expected-2026-12-15.json');

function run(args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function copyFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-expected-'));
  const file = path.join(dir, 'expected.json');
  fs.copyFileSync(fixture, file);
  return file;
}

describe('catalog parity', () => {
  it('accepts the expected state compared with itself', () => {
    const res = run(['--expected', fixture, '--actual', fixture]);
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain('public tables 57');
    expect(res.stdout).toContain('relation acl 1444');
    expect(res.stdout).toContain('in-scope differences: 0');
    expect(fs.statSync(fixture).size).toBeLessThan(1_000_000);
  });

  it('fails when one extra grant is added, and names that grant', () => {
    const file = copyFixture();
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    json.relation_acl.push({
      schema: 'public',
      name: 'characters',
      kind: 'r',
      grantee: 'anon',
      privilege: 'TRUNCATE',
      grantable: false,
    });
    fs.writeFileSync(file, JSON.stringify(json));
    const res = run(['--expected', fixture, '--actual', file]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('public.characters');
    expect(res.stderr).toContain('grantee=anon');
    expect(res.stderr).toContain('privilege=TRUNCATE');
  });

  it('fails when one function body hash changes, and names that function', () => {
    const file = copyFixture();
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const row = json.routines.find((item) => item.name === 'rls_auto_enable');
    expect(row).toBeTruthy();
    row.body_hash = '00000000000000000000000000000000';
    fs.writeFileSync(file, JSON.stringify(json));
    const res = run(['--expected', fixture, '--actual', file]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('rls_auto_enable()');
    expect(res.stderr).toContain('body_hash');
    expect(res.stderr).toContain('00000000000000000000000000000000');
  });

  it('fails when a public table has no RLS', () => {
    const file = copyFixture();
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    json.relations.push({
      schema: 'public',
      name: 'qa_no_rls',
      kind: 'r',
      owner: 'postgres',
      rls_enabled: false,
      rls_forced: false,
      reloptions: null,
      view_hash: null,
    });
    fs.writeFileSync(file, JSON.stringify(json));
    const res = run(['--expected', fixture, '--actual', file]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('public.qa_no_rls');
    expect(res.stderr).toContain('rls_enabled=false');
  });

  it('fails when a storage.objects policy body changes', () => {
    const file = copyFixture();
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const policy = json.policies.find(
      (item) => item.schema === 'storage' && item.name === 'Users can read own portraits',
    );
    expect(policy).toBeTruthy();
    policy.qual_hash = '00000000000000000000000000000000';
    fs.writeFileSync(file, JSON.stringify(json));
    const res = run(['--expected', fixture, '--actual', file]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('storage.objects');
    expect(res.stderr).toContain('Users can read own portraits');
    expect(res.stderr).toContain('qual_hash');
    expect(res.stderr).toContain('00000000000000000000000000000000');
  });

  it('prints platform rows as info and does not fail on them', () => {
    const raw = {
      relations: [
        {
          schema: 'storage',
          name: 'iceberg_tables',
          kind: 'r',
          owner: 'supabase_storage_admin',
          rls_enabled: true,
          rls_forced: false,
          reloptions: null,
        },
      ],
      extensions: [{ extname: 'supabase_vault', extversion: '0.3.2', schema: 'vault' }],
      default_acl: [
        { role: 'supabase_admin', schema: 'supabase_functions', objtype: 'r', acl: '' },
      ],
      publication_defs: [{ pubname: 'supabase_realtime' }],
      event_triggers: [{ evtname: 'issue_pg_graphql_access', evtevent: 'ddl_command_end' }],
      internal_trigger_count_excluded: 314,
    };
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-live-')), 'live.json');
    fs.writeFileSync(file, JSON.stringify(raw));
    const empty = path.join(path.dirname(file), 'empty.json');
    fs.writeFileSync(
      empty,
      JSON.stringify({
        buckets: [],
        columns: [],
        column_acl: [],
        constraints: [],
        default_acl: [],
        ensure_rls: [],
        enum_labels: [],
        indexes: [],
        policies: [],
        realtime_tables: [],
        relation_acl: [],
        relations: [],
        routine_acl: [],
        routines: [],
        schema_acl: [],
        schemas: [],
        sequence_owners: [],
        sequences: [],
        triggers: [],
        types: [],
      }),
    );
    const res = run(['--expected', empty, '--live', file]);
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain('in-scope differences: 0');
    expect(res.stdout).toContain('info extension supabase_vault 0.3.2');
    expect(res.stdout).toContain('storage.iceberg_tables');
    expect(res.stdout).toContain('info supabase_functions default ACL rows: 1');
    expect(res.stdout).toContain('supabase_realtime_messages_publication: absent');
    expect(res.stdout).toContain('issue_pg_graphql_access');
    expect(res.stdout).toContain('info internal triggers: 314');
  });
});
