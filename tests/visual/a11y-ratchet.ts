import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Accessibility ratchet
 * =====================
 * Stores the CURRENT set of axe violations (keyed by `path|theme|ruleId`) so CI
 * can hard-fail on NEW regressions without a red baseline on pre-existing issues.
 * Shrink the baseline as the migration fixes things.
 */
const BASELINE_PATH = join(process.cwd(), 'tests', 'visual', 'a11y-baseline.json');

export function keyFor(path: string, theme: string, ruleId: string): string {
  return `${path}|${theme}|${ruleId}`;
}

export function loadBaseline(): Set<string> {
  if (!existsSync(BASELINE_PATH)) return new Set();
  try {
    const parsed = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
    return new Set<string>(parsed.allowed ?? []);
  } catch {
    return new Set();
  }
}
