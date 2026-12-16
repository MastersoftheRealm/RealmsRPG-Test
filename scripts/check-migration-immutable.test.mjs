import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrationVersion } from './check-migration-immutable.mjs';

const scriptPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'check-migration-immutable.mjs',
);

/** @type {string[]} */
const tempDirs = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function initRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migration-immutable-'));
  tempDirs.push(dir);
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir });
  fs.mkdirSync(path.join(dir, 'supabase', 'migrations'), { recursive: true });
  return dir;
}

function writeMigration(dir, version, body = '-- ok') {
  const rel = `supabase/migrations/${version}_test.sql`;
  fs.writeFileSync(path.join(dir, rel), body);
  return rel;
}

function commitAll(dir, message) {
  execFileSync('git', ['add', '-A'], { cwd: dir });
  execFileSync('git', ['commit', '-m', message], { cwd: dir });
}

function runCheck(dir, baseRef, extraEnv = {}) {
  return execFileSync('node', [scriptPath], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      REALMS_REPO_ROOT: dir,
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_EVENT_PATH: path.join(dir, 'event.json'),
      GITHUB_BASE_SHA: baseRef,
      ...extraEnv,
    },
  });
}

function runCheckFails(dir, baseRef, extraEnv = {}) {
  expect(() => runCheck(dir, baseRef, extraEnv)).toThrow();
}

describe('migrationVersion', () => {
  it('parses the timestamp prefix', () => {
    expect(migrationVersion('supabase/migrations/20261216000100_grants.sql')).toBe(
      '20261216000100',
    );
    expect(migrationVersion('supabase/migrations/foo.sql')).toBeNull();
  });
});

describe('check-migration-immutable.mjs', () => {
  it('allows adding a new migration file', () => {
    const dir = initRepo();
    writeMigration(dir, '20260101000000', '-- base');
    commitAll(dir, 'base');
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    writeMigration(dir, '20260202000000', '-- new');
    commitAll(dir, 'add');
    fs.writeFileSync(
      path.join(dir, 'event.json'),
      JSON.stringify({ pull_request: { base: { sha: base } } }),
    );
    expect(runCheck(dir, base)).toMatch(/OK/);
  });

  it('fails when a base migration is edited', () => {
    const dir = initRepo();
    const rel = writeMigration(dir, '20260101000000', '-- base');
    commitAll(dir, 'base');
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(dir, rel), '-- edited');
    commitAll(dir, 'edit');
    fs.writeFileSync(
      path.join(dir, 'event.json'),
      JSON.stringify({ pull_request: { base: { sha: base } } }),
    );
    runCheckFails(dir, base);
  });

  it('fails when a base migration is deleted', () => {
    const dir = initRepo();
    const rel = writeMigration(dir, '20260101000000', '-- base');
    commitAll(dir, 'base');
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    fs.unlinkSync(path.join(dir, rel));
    commitAll(dir, 'delete');
    fs.writeFileSync(
      path.join(dir, 'event.json'),
      JSON.stringify({ pull_request: { base: { sha: base } } }),
    );
    runCheckFails(dir, base);
  });

  it('fails on rename of a base migration', () => {
    const dir = initRepo();
    const rel = writeMigration(dir, '20260101000000', '-- base');
    commitAll(dir, 'base');
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    fs.renameSync(
      path.join(dir, rel),
      path.join(dir, 'supabase/migrations/20260101000000_renamed.sql'),
    );
    commitAll(dir, 'rename');
    fs.writeFileSync(
      path.join(dir, 'event.json'),
      JSON.stringify({ pull_request: { base: { sha: base } } }),
    );
    runCheckFails(dir, base);
  });

  it('fails on rename plus content edit', () => {
    const dir = initRepo();
    const rel = writeMigration(dir, '20260101000000', '-- base');
    commitAll(dir, 'base');
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    fs.renameSync(
      path.join(dir, rel),
      path.join(dir, 'supabase/migrations/20260101000000_renamed.sql'),
    );
    fs.writeFileSync(path.join(dir, 'supabase/migrations/20260101000000_renamed.sql'), '-- edited');
    commitAll(dir, 'rename-edit');
    fs.writeFileSync(
      path.join(dir, 'event.json'),
      JSON.stringify({ pull_request: { base: { sha: base } } }),
    );
    runCheckFails(dir, base);
  });

  it('fails when a migration is moved out of supabase/migrations (pathspec shows D)', () => {
    const dir = initRepo();
    const rel = writeMigration(dir, '20260101000000', '-- base');
    commitAll(dir, 'base');
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    fs.mkdirSync(path.join(dir, 'elsewhere'), { recursive: true });
    fs.renameSync(path.join(dir, rel), path.join(dir, 'elsewhere/moved.sql'));
    commitAll(dir, 'move-out');
    fs.writeFileSync(
      path.join(dir, 'event.json'),
      JSON.stringify({ pull_request: { base: { sha: base } } }),
    );
    runCheckFails(dir, base);
  });

  it('fails when a new migration version is lower than the highest on base', () => {
    const dir = initRepo();
    writeMigration(dir, '20260202000000', '-- high');
    commitAll(dir, 'base');
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    writeMigration(dir, '20260101000000', '-- low insert');
    commitAll(dir, 'low');
    fs.writeFileSync(
      path.join(dir, 'event.json'),
      JSON.stringify({ pull_request: { base: { sha: base } } }),
    );
    runCheckFails(dir, base);
  });
});
