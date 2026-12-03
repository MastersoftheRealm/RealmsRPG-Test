#!/usr/bin/env node
/**
 * ClickUp task fingerprint (plan/description guardrail).
 * Usage: node scripts/clickup-task-fingerprint.mjs <taskId>
 * Prints sha256 hex only. Never prints CLICKUP_API_TOKEN or task description.
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @typedef {{ name: string, markdown_description: string | null, assignees: number[], custom_fields: [string, unknown][] }} ClickUpFingerprintRecord */

/**
 * Code-unit string order (not locale-sensitive).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareCodeUnitStrings(a, b) {
  const sa = String(a);
  const sb = String(b);
  if (sa < sb) return -1;
  if (sa > sb) return 1;
  return 0;
}

/**
 * JSON with keys sorted at every level, no insignificant whitespace.
 * @param {unknown} value
 * @returns {string}
 */
export function stableJsonStringify(value) {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'null';
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableJsonStringify(v)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map((k) => `${stableJsonStringify(k)}:${stableJsonStringify(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Pure canonical record for hashing (assignees and custom_fields sorted).
 * @param {{ name?: string, markdown_description?: string | null, assignees?: number[], custom_fields?: [string, unknown][] }} input
 * @returns {ClickUpFingerprintRecord}
 */
export function buildClickUpFingerprintRecord(input) {
  return {
    name: input.name ?? '',
    markdown_description: input.markdown_description ?? null,
    assignees: [...(input.assignees ?? [])].map(Number).sort((a, b) => a - b),
    custom_fields: [...(input.custom_fields ?? [])]
      .map(([id, value]) => [String(id), value === undefined ? null : value])
      .sort((a, b) => compareCodeUnitStrings(String(a[0]), String(b[0]))),
  };
}

/**
 * @param {ClickUpFingerprintRecord | ReturnType<typeof buildClickUpFingerprintRecord>} input
 * @returns {string} sha256 hex
 */
export function sha256HexFromFingerprintInput(input) {
  const record = buildClickUpFingerprintRecord(input);
  const canonical = stableJsonStringify(record);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * @param {Record<string, unknown>} task ClickUp GET /task/{id} body (markdown_description when requested)
 * @returns {ClickUpFingerprintRecord}
 */
export function recordFromClickUpTask(task) {
  const assignees = (task.assignees ?? []).map((a) => Number(/** @type {{ id: number }} */ (a).id));
  const custom_fields = (task.custom_fields ?? []).map((cf) => {
    const row = /** @type {{ id: string, value?: unknown }} */ (cf);
    const unset = row.value === undefined || row.value === null;
    return [String(row.id), unset ? null : row.value];
  });
  return buildClickUpFingerprintRecord({
    name: String(task.name ?? ''),
    markdown_description:
      task.markdown_description === undefined ? null : String(task.markdown_description),
    assignees,
    custom_fields,
  });
}

/**
 * @param {Record<string, unknown>} task
 * @returns {string}
 */
export function fingerprintHexFromClickUpTask(task) {
  return sha256HexFromFingerprintInput(recordFromClickUpTask(task));
}

async function main() {
  const taskId = process.argv[2];
  const token = process.env.CLICKUP_API_TOKEN;
  if (!taskId) {
    process.stderr.write('missing task id argument\n');
    process.exitCode = 1;
    return;
  }
  if (!token) {
    process.stderr.write('missing CLICKUP_API_TOKEN\n');
    process.exitCode = 1;
    return;
  }
  const url = `https://api.clickup.com/api/v2/task/${encodeURIComponent(taskId)}?include_markdown_description=true`;
  let res;
  try {
    res = await fetch(url, {
      headers: { Authorization: token, 'Content-Type': 'application/json' },
    });
  } catch {
    process.stderr.write('HTTP request failed\n');
    process.exitCode = 1;
    return;
  }
  if (!res.ok) {
    process.stderr.write(`HTTP ${res.status}\n`);
    process.exitCode = 1;
    return;
  }
  const task = await res.json();
  const hex = fingerprintHexFromClickUpTask(task);
  process.stdout.write(`${hex}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
