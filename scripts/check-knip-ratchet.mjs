#!/usr/bin/env node
/**
 * Knip ratchet — two passes, one baseline.
 *
 * Default (`knip --reporter json`): unused export and exported-type counts
 * must not rise above `unusedExports` / `unusedTypes` in knip-ratchet-baseline.json.
 *
 * Production (`knip --production --include exports,types,files --reporter json`):
 * the exact set of unused exports, types, and files must match `production`.
 * A new file + name + kind fails. A baseline entry knip no longer reports fails
 * until the baseline is rewritten. `src/test-helpers/` and `*.fixture.ts` are
 * outside this pass.
 *
 *   node scripts/check-knip-ratchet.mjs
 *   node scripts/check-knip-ratchet.mjs --update-baseline
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeJson } from './lib/count-ratchet.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const BASELINE_PATH = path.join(__dirname, 'knip-ratchet-baseline.json');
const UPDATE = process.argv.includes('--update-baseline');
const DEFAULT_KNIP_ARGS = ['--reporter', 'json'];
const PRODUCTION_KNIP_ARGS = [
  '--production',
  '--include',
  'exports,types,files',
  '--reporter',
  'json',
];

/** @param {unknown} knip */
export function countKnipUnusedFromReport(knip) {
  let unusedExports = 0;
  let unusedTypes = 0;
  const issues = knip?.issues;
  if (!issues || typeof issues !== 'object') {
    throw new Error('knip JSON missing an issues object');
  }
  for (const issue of Object.values(issues)) {
    unusedExports += (issue.exports || []).length;
    unusedTypes += (issue.types || []).length;
  }
  return { unusedExports, unusedTypes };
}

/**
 * @param {{ file: string, name?: string, kind: string }} row
 * @returns {{ file: string, name: string, kind: string }}
 */
function productionKey(row) {
  return { file: row.file, name: row.name ?? '', kind: row.kind };
}

/**
 * Code-unit order: file, then kind, then name (empty string when there is no name).
 * @param {{ file: string, name?: string, kind: string }} a
 * @param {{ file: string, name?: string, kind: string }} b
 */
function compareProductionRows(a, b) {
  if (a.file < b.file) return -1;
  if (a.file > b.file) return 1;
  if (a.kind < b.kind) return -1;
  if (a.kind > b.kind) return 1;
  const aName = a.name ?? '';
  const bName = b.name ?? '';
  if (aName < bName) return -1;
  if (aName > bName) return 1;
  return 0;
}

/**
 * @param {{ file: string, name?: string, kind: string }[]} rows
 */
export function sortProductionRows(rows) {
  return rows.map(productionKey).sort(compareProductionRows);
}

/**
 * @param {{ file: string, name: string, kind: string }} row
 */
function writtenProductionRow(row) {
  if (row.kind === 'file') return { file: row.file, kind: 'file' };
  return { file: row.file, name: row.name, kind: row.kind };
}

/**
 * @param {unknown} knip
 * @returns {{ file: string, name?: string, kind: string }[]}
 */
export function productionRowsFromReport(knip) {
  if (!knip || typeof knip !== 'object') {
    throw new Error('knip JSON missing a report object');
  }
  if (!Array.isArray(knip.files)) {
    throw new Error('knip JSON missing a files array');
  }
  const issues = knip.issues;
  if (!Array.isArray(issues)) {
    throw new Error('knip JSON missing an issues array');
  }
  /** @type {{ file: string, name?: string, kind: string }[]} */
  const rows = [];
  for (const file of knip.files) {
    if (typeof file !== 'string' || !file) {
      throw new Error('knip files entry is not a path');
    }
    rows.push({ file: file.replaceAll('\\', '/'), kind: 'file' });
  }
  for (const issue of issues) {
    const file = String(issue?.file || '').replaceAll('\\', '/');
    if (!file) throw new Error('knip issue missing file');
    for (const exp of issue.exports || []) {
      if (!exp?.name) throw new Error(`knip export missing name in ${file}`);
      rows.push({ file, name: exp.name, kind: 'export' });
    }
    for (const typ of issue.types || []) {
      if (!typ?.name) throw new Error(`knip type missing name in ${file}`);
      rows.push({ file, name: typ.name, kind: 'type' });
    }
  }
  return rows;
}

/**
 * @param {{ file: string, name: string, kind: string }} row
 * @param {'added' | 'removed'} which
 */
function productionSetError(row, which) {
  const verb = which === 'added' ? 'added' : 'removed';
  return `production ${verb} file ${row.file} name ${row.name} kind ${row.kind}`;
}

/**
 * @param {{ file: string, name?: string, kind: string }[]} measured
 * @param {{ file: string, name?: string, kind: string }[]} baseline
 * @returns {string[]}
 */
export function diffProductionSet(measured, baseline) {
  const left = sortProductionRows(measured);
  const right = sortProductionRows(baseline);
  /** @type {string[]} */
  const errors = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (j >= right.length || (i < left.length && compareProductionRows(left[i], right[j]) < 0)) {
      errors.push(productionSetError(left[i], 'added'));
      i += 1;
    } else if (i >= left.length || compareProductionRows(left[i], right[j]) > 0) {
      errors.push(productionSetError(right[j], 'removed'));
      j += 1;
    } else {
      i += 1;
      j += 1;
    }
  }
  return errors;
}

/** @returns {string} */
function resolveKnipBin(root) {
  const localBin = path.join(root, 'node_modules', '.bin', 'knip');
  if (fs.existsSync(localBin)) return localBin;
  const noInstall = spawnSync('npx', ['--no-install', 'knip', '--version'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (noInstall.status === 0) return 'npx';
  throw new Error(
    'knip is not installed in this repo. Run npm ci from the repository root, then retry.',
  );
}

/**
 * Spawn knip, accept exit 0 or 1, and return the parsed JSON report.
 * @param {string[]} knipArgs
 * @param {string} root
 */
function readKnipJson(knipArgs, root) {
  const bin = resolveKnipBin(root);
  const args = bin === 'npx' ? ['--no-install', 'knip', ...knipArgs] : [...knipArgs];
  const result = spawnSync(bin, args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, DOTENV_CONFIG_QUIET: 'true' },
  });

  if (result.error) {
    throw new Error(`Failed to run knip: ${result.error.message}`);
  }

  const raw = (result.stdout || '').trim();
  const stderr = (result.stderr || '').trim();
  if (!raw) {
    throw new Error(
      `knip produced no JSON (exit ${result.status ?? 'unknown'})${stderr ? `: ${stderr}` : ''}`,
    );
  }

  /** @type {unknown} */
  let knip;
  try {
    knip = JSON.parse(raw);
  } catch (parseErr) {
    const msg = parseErr instanceof Error ? parseErr.message : String(parseErr);
    throw new Error(
      `knip JSON parse failed (exit ${result.status ?? 'unknown'}): ${msg}. stderr: ${stderr || '(none)'}`,
    );
  }

  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`knip exited with status ${result.status}${stderr ? `: ${stderr}` : ''}`);
  }

  return knip;
}

/** @returns {{ unusedExports: number, unusedTypes: number }} */
export function measureKnipUnused(root = ROOT) {
  return countKnipUnusedFromReport(readKnipJson(DEFAULT_KNIP_ARGS, root));
}

/**
 * Default pass plus the production exact set. Tests inject a replacement.
 * @returns {{ unusedExports: number, unusedTypes: number, production: { file: string, name?: string, kind: string }[] }}
 */
function measureKnipPasses(root = ROOT) {
  const counts = countKnipUnusedFromReport(readKnipJson(DEFAULT_KNIP_ARGS, root));
  const production = productionRowsFromReport(readKnipJson(PRODUCTION_KNIP_ARGS, root));
  return { ...counts, production };
}

/**
 * @param {{ unusedExports: number, unusedTypes: number }} measured
 * @param {{ unusedExports: number, unusedTypes: number }} baseline
 * @returns {string[]}
 */
export function diffKnipRatchet(measured, baseline) {
  /** @type {string[]} */
  const errors = [];
  if (measured.unusedExports > baseline.unusedExports) {
    errors.push(
      `unusedExports ${measured.unusedExports} > baseline ${baseline.unusedExports}. Remove dead exports or run npm run tasks:knip-ratchet:update after intentional cleanup.`,
    );
  }
  if (measured.unusedTypes > baseline.unusedTypes) {
    errors.push(
      `unusedTypes ${measured.unusedTypes} > baseline ${baseline.unusedTypes}. Remove dead exported types or run npm run tasks:knip-ratchet:update after intentional cleanup.`,
    );
  }
  return errors;
}

/** @returns {{ unusedExports: number, unusedTypes: number, production?: unknown }} */
export function readKnipBaseline(baselinePath) {
  if (!fs.existsSync(baselinePath)) {
    throw new Error(
      `Missing knip ratchet baseline at ${path.relative(ROOT, baselinePath)}. Run npm run tasks:knip-ratchet:update after verifying knip counts.`,
    );
  }
  return JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
}

export function runKnipRatchetCheck({
  baselinePath = BASELINE_PATH,
  update = UPDATE,
  root = ROOT,
  measure = measureKnipPasses,
} = {}) {
  const measured = measure(root);
  if (update) {
    if (!Array.isArray(measured.production)) {
      throw new Error('production knip report was not measured.');
    }
    const production = sortProductionRows(measured.production).map(writtenProductionRow);
    const next = {
      unusedExports: measured.unusedExports,
      unusedTypes: measured.unusedTypes,
      production,
    };
    writeJson(baselinePath, next);
    console.log(
      `Updated knip ratchet baseline (unusedExports=${next.unusedExports}, unusedTypes=${next.unusedTypes}, production=${production.length}).`,
    );
    return { ok: true, measured: next };
  }

  let baseline;
  try {
    baseline = readKnipBaseline(baselinePath);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, errors: [message], measured, baseline: null };
  }

  const errors = diffKnipRatchet(measured, baseline);
  if (
    !Object.prototype.hasOwnProperty.call(baseline, 'production') ||
    !Array.isArray(baseline.production)
  ) {
    errors.push('knip-ratchet-baseline.json is missing the production key.');
  } else if (!Array.isArray(measured.production)) {
    errors.push('production knip report was not measured.');
  } else {
    errors.push(...diffProductionSet(measured.production, baseline.production));
  }
  if (errors.length) {
    return { ok: false, errors, measured, baseline };
  }

  const belowBaseline =
    measured.unusedExports < baseline.unusedExports || measured.unusedTypes < baseline.unusedTypes;

  console.log(
    `Knip ratchet OK (unusedExports=${measured.unusedExports}, unusedTypes=${measured.unusedTypes}, production=${measured.production.length}, no regressions).`,
  );
  if (belowBaseline) {
    console.log(
      'Knip counts are below the committed baseline; run npm run tasks:knip-ratchet:update to lock in the improvement.',
    );
  }
  return { ok: true, measured, baseline, belowBaseline };
}

/** @param {string[]} errors */
export function formatKnipRatchetFailure(errors) {
  return [
    'Knip unused-export ratchet failed (audit D4 dead-code).',
    ...errors.map((e) => `  - ${e}`),
    'When counts drop in a cleanup PR, run: npm run tasks:knip-ratchet:update',
    'Added a test-only export or file? Import it from production code, or move the helper under src/test-helpers/. Intentional cleanup: npm run tasks:knip-ratchet:update. Procedure: the knip row in scripts/README.md.',
  ].join('\n');
}

function main() {
  const result = runKnipRatchetCheck();
  if (!result.ok) {
    console.error(formatKnipRatchetFailure(result.errors));
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
