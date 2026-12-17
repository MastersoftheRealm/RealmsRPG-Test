#!/usr/bin/env node
/**
 * Reset the local Supabase database after verifying DB_URL is loopback-only.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertLocalDatabaseUrl } from './lib/supabase-production-url.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(repoRoot, 'supabase', 'config.toml');

/**
 * @returns {number}
 */
function readDbPortFromConfig() {
  let text;
  try {
    text = fs.readFileSync(configPath, 'utf8');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Unable to read supabase/config.toml: ${message}`);
  }

  const dbSection = text.match(/\[db\][\s\S]*?(?=\r?\n\[|$)/);
  if (!dbSection) {
    throw new Error('supabase/config.toml is missing a [db] section');
  }

  const portLine = dbSection[0].match(/^\s*port\s*=\s*(\d+)\s*$/m);
  if (!portLine) {
    return 54322;
  }

  const port = Number(portLine[1]);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`supabase/config.toml [db].port is not a valid TCP port: ${portLine[1]}`);
  }
  return port;
}

function localDbUrlFromSupabaseStatus() {
  const res = spawnSync('supabase', ['status', '-o', 'env'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new Error(`supabase status failed:\n${res.stderr || res.stdout}`);
  }
  const line = (res.stdout ?? '').split('\n').find((row) => row.startsWith('DB_URL='));
  if (!line) {
    throw new Error('supabase status did not print DB_URL');
  }
  return line.slice('DB_URL='.length).replace(/^['"]|['"]$/g, '');
}

function runLocalDbReset() {
  const res = spawnSync('supabase', ['db', 'reset'], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

const configPort = readDbPortFromConfig();
const dbUrl = localDbUrlFromSupabaseStatus();
assertLocalDatabaseUrl(dbUrl, configPort);
runLocalDbReset();
