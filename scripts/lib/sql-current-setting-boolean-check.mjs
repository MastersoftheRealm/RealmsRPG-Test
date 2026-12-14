import fs from 'node:fs';
import path from 'node:path';

const SQL_ROOT = 'sql';

/** @typedef {{ file: string; line: number; text: string }} SqlCurrentSettingViolation */

const UNSAFE_BOOLEAN_ASSIGN = /^\s*[\w.]+\s*:=\s*(?!coalesce\s*\()current_setting\s*\(/i;

/**
 * @param {string} sql
 * @param {string} file
 * @returns {SqlCurrentSettingViolation[]}
 */
export function findUnsafeCurrentSettingBooleanAssignments(sql, file) {
  /** @type {SqlCurrentSettingViolation[]} */
  const violations = [];
  const lines = sql.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.includes('current_setting(')) continue;
    if (!/:=/.test(line)) continue;
    if (!/=/.test(line.split(':=')[1] ?? '')) continue;
    if (!UNSAFE_BOOLEAN_ASSIGN.test(line)) continue;
    violations.push({ file, line: i + 1, text: line.trim() });
  }
  return violations;
}

/**
 * @param {string} [repoRoot]
 * @returns {SqlCurrentSettingViolation[]}
 */
export function scanRepoSqlForUnsafeCurrentSettingBoolean(repoRoot = process.cwd()) {
  /** @type {SqlCurrentSettingViolation[]} */
  const all = [];
  const sqlDir = path.join(repoRoot, SQL_ROOT);
  if (!fs.existsSync(sqlDir)) return all;

  /** @param {string} dir */
  function walk(dir) {
    for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, name.name);
      if (name.isDirectory()) {
        walk(full);
        continue;
      }
      if (!name.name.endsWith('.sql')) continue;
      const rel = path.relative(repoRoot, full).split(path.sep).join('/');
      const sql = fs.readFileSync(full, 'utf8');
      all.push(...findUnsafeCurrentSettingBooleanAssignments(sql, rel));
    }
  }
  walk(sqlDir);
  return all;
}
