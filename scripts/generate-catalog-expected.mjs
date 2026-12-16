#!/usr/bin/env node
/**
 * Build scripts/fixtures/catalog-expected-2026-12-15.json from the Dec 15
 * catalog export directory (the store copy, not a committed raw dump).
 *
 *   node scripts/generate-catalog-expected.mjs --export /path/to/prod-catalog-2026-12-15
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPECTED_SECTIONS, loadExportDir, normalizeCatalog } from './lib/catalog-expected.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outPath = path.join(repoRoot, 'scripts', 'fixtures', 'catalog-expected-2026-12-15.json');

function exportDir() {
  const index = process.argv.indexOf('--export');
  const dir = index === -1 ? '' : process.argv[index + 1];
  if (!dir) throw new Error('--export <catalog directory> is required');
  return dir;
}

function main() {
  const raw = loadExportDir(exportDir());
  const expected = normalizeCatalog(raw);
  const missing = EXPECTED_SECTIONS.filter((section) => !(section in expected));
  if (missing.length) throw new Error(`normalizer dropped ${missing.join(', ')}`);
  const hashes = expected.routines.map((item) => item.body_hash);
  if (
    hashes.length !== 49 ||
    hashes.some((hash) => typeof hash !== 'string' || hash.length !== 32)
  ) {
    throw new Error(`expected 49 function body hashes, found ${hashes.filter(Boolean).length}`);
  }
  const text = `${JSON.stringify(expected, null, 2)}\n`;
  if (/"qual":|"with_check":|"body":/.test(text)) {
    throw new Error('expected file contains policy or function text');
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, text);
  const formatted = spawnSync(
    process.execPath,
    [path.join(repoRoot, 'node_modules', 'prettier', 'bin', 'prettier.cjs'), '--write', outPath],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  if (formatted.status !== 0) {
    throw new Error(formatted.stderr || formatted.stdout || 'prettier failed');
  }
  const bytes = fs.statSync(outPath).size;
  if (bytes >= 1_000_000) throw new Error(`expected file is ${bytes} bytes`);
  console.log(`wrote ${path.relative(repoRoot, outPath)} (${bytes} bytes)`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
