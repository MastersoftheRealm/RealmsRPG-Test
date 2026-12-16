import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'check-catalog-parity.mjs');
const fixture = path.join(repoRoot, 'scripts', 'fixtures', 'prod-catalog-2026-12-15');

function copyDir(src, dest) {
  fs.cpSync(src, dest, { recursive: true });
}

function run(args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('catalog parity fixture', () => {
  it('accepts the Dec 15 export compared with itself', () => {
    const res = run([
      '--fixture',
      fixture,
      '--actual',
      fixture,
      '--exceptions',
      path.join(os.tmpdir(), 'no-such-exceptions.json'),
    ]);
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain('public tables 57');
    expect(res.stdout).toContain('relation acl 1632');
  });

  it('fails when one extra grant is added, and names that grant', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-grant-'));
    copyDir(fixture, dir);
    const file = path.join(dir, '04_relation_acl_exploded.json');
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    json.relation_acl_exploded.push({
      schema: 'public',
      name: 'characters',
      kind: 'r',
      acl_is_default: false,
      grantor: 'postgres',
      grantee: 'anon',
      privilege_type: 'TRUNCATE',
      is_grantable: false,
    });
    fs.writeFileSync(file, JSON.stringify(json));
    const res = run(['--fixture', fixture, '--actual', dir]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('public.characters');
    expect(res.stderr).toContain('grantee=anon');
    expect(res.stderr).toContain('privilege=TRUNCATE');
  });

  it('fails when one function body hash changes, and names that function', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-hash-'));
    copyDir(fixture, dir);
    const file = path.join(dir, '07_routines.json');
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const row = json.routines.find((item) => item.name === 'rls_auto_enable');
    expect(row).toBeTruthy();
    row.body_hash = '00000000000000000000000000000000';
    fs.writeFileSync(file, JSON.stringify(json));
    const res = run(['--fixture', fixture, '--actual', dir]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('rls_auto_enable()');
    expect(res.stderr).toContain('body_hash');
    expect(res.stderr).toContain('00000000000000000000000000000000');
  });

  it('accepts only a named platform row, and still fails on any other difference', () => {
    const expected = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-ex-prod-'));
    const actual = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-ex-local-'));
    copyDir(fixture, expected);
    copyDir(fixture, actual);
    const file = path.join(actual, '15_extensions.json');
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const vault = json.extensions.find((item) => item.extname === 'supabase_vault');
    const prod = { ...vault };
    vault.extversion = '9.9.9';
    fs.writeFileSync(file, JSON.stringify(json));
    const exceptions = path.join(actual, 'exceptions.json');
    const entry = {
      section: 'extensions',
      schema: 'vault',
      object: 'supabase_vault',
      prod,
      local: vault,
      reason: 'named platform row for this test',
    };
    fs.writeFileSync(exceptions, JSON.stringify([entry]));
    const ok = run(['--fixture', expected, '--actual', actual, '--exceptions', exceptions]);
    expect(ok.status, ok.stderr).toBe(0);

    const other = path.join(actual, '04_relation_acl_exploded.json');
    const grants = JSON.parse(fs.readFileSync(other, 'utf8'));
    grants.relation_acl_exploded.push({
      schema: 'public',
      name: 'characters',
      kind: 'r',
      acl_is_default: false,
      grantor: 'postgres',
      grantee: 'anon',
      privilege_type: 'TRUNCATE',
      is_grantable: false,
    });
    fs.writeFileSync(other, JSON.stringify(grants));
    const failed = run(['--fixture', expected, '--actual', actual, '--exceptions', exceptions]);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('privilege=TRUNCATE');
  });
});
