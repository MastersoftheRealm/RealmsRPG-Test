#!/usr/bin/env node
/**
 * Reject non-Linux Playwright visual snapshot baselines under tests/visual/.
 *
 * Committed PNGs must end with `-linux.png` (Playwright's Linux chromium suffix).
 * Windows/macOS `--update-snapshots` creates `*-win32.png` / `*-darwin.png` that
 * must not land in the repo.
 *
 *   node scripts/check-visual-baselines-linux-only.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.join(__dirname, '..');
const SNAPSHOT_GLOB_SUFFIX = '-snapshots';

/**
 * @param {string[]} relativePaths repo-relative or absolute paths to PNG files
 * @returns {string[]} paths whose basename does not end with `-linux.png`
 */
export function findNonLinuxSnapshots(relativePaths) {
  const invalid = [];
  for (const p of relativePaths) {
    const base = path.basename(p);
    if (!base.endsWith('.png')) continue;
    if (!base.endsWith('-linux.png')) {
      invalid.push(p);
    }
  }
  return invalid.sort();
}

/**
 * @param {string} rootDir repository root
 * @returns {string[]} invalid snapshot paths (relative to rootDir)
 */
export function checkVisualBaselines(rootDir = DEFAULT_ROOT) {
  const visualRoot = path.join(rootDir, 'tests', 'visual');
  if (!fs.existsSync(visualRoot)) {
    return [];
  }
  /** @type {string[]} */
  const pngPaths = [];
  walk(visualRoot, (abs) => {
    if (!abs.endsWith('.png')) return;
    if (!abs.includes(SNAPSHOT_GLOB_SUFFIX)) return;
    pngPaths.push(path.relative(rootDir, abs).split(path.sep).join('/'));
  });
  return findNonLinuxSnapshots(pngPaths);
}

/**
 * @param {string} dir
 * @param {(absPath: string) => void} onFile
 */
function walk(dir, onFile) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walk(abs, onFile);
    } else if (ent.isFile()) {
      onFile(abs);
    }
  }
}

function main() {
  const invalid = checkVisualBaselines(DEFAULT_ROOT);
  if (invalid.length === 0) {
    console.log('Visual baseline check OK (Linux-only snapshots under tests/visual/).');
    return;
  }
  console.error(
    `Found ${invalid.length} non-Linux visual baseline PNG(s). Only *-linux.png may be committed:\n`,
  );
  for (const p of invalid) {
    console.error(`  ${p}`);
  }
  console.error(
    '\nRe-baseline from Linux (CI artifacts or ubuntu runner). Delete *-win32.png / *-darwin.png locally.',
  );
  process.exit(1);
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main();
}
