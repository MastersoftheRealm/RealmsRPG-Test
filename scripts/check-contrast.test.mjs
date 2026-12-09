import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

function run(args) {
  const script = fileURLToPath(new URL('./check-contrast.mjs', import.meta.url));
  const root = path.resolve(path.dirname(script), '..');
  return spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' });
}

const LINES = [
  '  [PASS] light 15.86 (min 4.5)  Body text on app background  (--color-text-primary on --color-background)',
  '  [PASS] dark  16.02 (min 4.5)  Body text on app background  (--color-text-primary on --color-background)',
  '  [PASS] light  4.95 (min 4.5)  Muted text on surface  (--color-text-muted on --color-surface)',
  '  [PASS] dark   5.62 (min 4.5)  Muted text on surface  (--color-text-muted on --color-surface)',
];

describe('contrast gate', () => {
  it('exits 0 when no pair fails', () => {
    expect(run([]).status).toBe(0);
  });

  it('reports 0 FAIL and the pinned pair lines', () => {
    const report = run(['--report']);
    expect(report.stdout).toContain('\n0 FAIL,');
    for (const line of LINES) expect(report.stdout).toContain(line);
  });
});
