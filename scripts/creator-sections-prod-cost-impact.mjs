#!/usr/bin/env node
/**
 * Compare stored vs newly computed official library energy (read-only SELECTs).
 *
 * Usage (from repo root, with .env.local credentials):
 *   node scripts/creator-sections-prod-cost-impact.mjs
 *
 * Prints counts and names only — no secrets, no row payloads.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vitestArgs = [
  'vitest',
  'run',
  'scripts/creator-sections-prod-cost-impact.vitest.ts',
  '--config',
  'vitest.config.ts',
];

const result = spawnSync('npx', vitestArgs, { stdio: 'inherit', cwd: repoRoot, env: process.env });
process.exit(result.status ?? 1);
