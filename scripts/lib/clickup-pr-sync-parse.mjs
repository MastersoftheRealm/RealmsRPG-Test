/**
 * Parse ClickUp task id(s) from a PR body for clickup-pr-sync.
 * Reads only the first `- Task:` line under `## ClickUp`.
 *
 * Plan text documents `\b([0-9a-z]{9})\b`; Realms task ids are 11 chars (`1[0-9a-z]{9,12}`).
 * A bare `{9}` match also hits English words on the Task line (e.g. "hardening").
 */

const TASK_ID_SEGMENT = /1[0-9a-z]{9,12}/;
const TASK_ID_WORD = new RegExp(`\\b(${TASK_ID_SEGMENT.source})\\b`, 'g');
const CLICKUP_TASK_IN_URL = new RegExp(`/t/(${TASK_ID_SEGMENT.source})\\b`, 'gi');

const AI_DEV_PIPELINE_LIST_ID = '1600280000004696';

/**
 * @param {string | null | undefined} body
 * @returns {string | null}
 */
export function extractClickUpTaskLine(body) {
  if (!body) return null;
  const idx = body.indexOf('## ClickUp');
  if (idx === -1) return null;
  const rest = body.slice(idx);
  const sectionMatch = rest.match(/^## ClickUp\r?\n([\s\S]*?)(?=^## )/m);
  const section = sectionMatch ? sectionMatch[1] : rest.slice('## ClickUp'.length);
  for (const line of section.split(/\r?\n/)) {
    if (/^-\s*Task\s*:/i.test(line)) return line;
  }
  return null;
}

/**
 * @param {string} taskLine
 * @returns {string[]}
 */
export function taskIdsFromTaskLine(taskLine) {
  const fromUrl = [...taskLine.matchAll(CLICKUP_TASK_IN_URL)].map((m) => m[1]);
  const fromBare = [...taskLine.matchAll(TASK_ID_WORD)].map((m) => m[1]);
  return [...new Set([...fromUrl, ...fromBare])];
}

/**
 * @param {string | null | undefined} body
 * @returns {{ ok: true, id: string } | { ok: false, reason: string }}
 */
export function resolveSingleTaskIdFromBody(body) {
  const taskLine = extractClickUpTaskLine(body);
  if (!taskLine) {
    return { ok: false, reason: 'no_task_line' };
  }
  const ids = taskIdsFromTaskLine(taskLine);
  if (ids.length === 0) {
    return { ok: false, reason: 'no_id' };
  }
  if (ids.length > 1) {
    return { ok: false, reason: `multi:${ids.join(',')}` };
  }
  return { ok: true, id: ids[0] };
}

/**
 * @param {string} headRefName
 * @param {string} title
 * @returns {string | null}
 */
export function skipReasonForPr(headRefName, title) {
  if (headRefName?.startsWith('studio/') || headRefName?.startsWith('cursor/studio-')) {
    return 'skip:branch';
  }
  if (title.includes('DO NOT MERGE')) {
    return 'skip:title';
  }
  return null;
}

/**
 * @param {string | null | undefined} body
 * @param {string} headRefName
 * @param {string} title
 * @returns {string}
 */
export function classifyPrBody(body, headRefName, title) {
  const skip = skipReasonForPr(headRefName, title);
  if (skip) return skip;
  const resolved = resolveSingleTaskIdFromBody(body);
  if (!resolved.ok) {
    if (resolved.reason.startsWith('multi:')) return resolved.reason;
    return `skip:${resolved.reason}`;
  }
  return resolved.id;
}

export { AI_DEV_PIPELINE_LIST_ID };
