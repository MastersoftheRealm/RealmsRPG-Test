#!/usr/bin/env node
/**
 * Guard against silent-green authenticated E2E waivers in ui-verify.yml.
 *
 *   node scripts/check-no-e2e-silent-waiver.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKFLOW_REL = '.github/workflows/ui-verify.yml';

const AUTH_E2E_IF = "needs.static-gates.outputs.auth_e2e_configured == 'true'";

/**
 * @param {string} yaml full workflow text
 * @param {string} jobId
 * @returns {string | null} job body (indented content under the job key)
 */
export function extractJobBlock(yaml, jobId) {
  const marker = `\n  ${jobId}:\n`;
  const idx = yaml.indexOf(marker);
  if (idx === -1) return null;
  const after = yaml.slice(idx + marker.length);
  const next = after.search(/\n  [a-z][a-z0-9-]*:\n/);
  return next === -1 ? after : after.slice(0, next);
}

/**
 * @param {string} yamlText
 * @returns {string[]} violation messages (empty = OK)
 */
export function checkNoE2eSilentWaiver(yamlText) {
  /** @type {string[]} */
  const errors = [];

  if (/E2E_OPTIONAL/.test(yamlText)) {
    errors.push('E2E_OPTIONAL must not appear in ui-verify.yml (retired silent-green waiver).');
  }

  if (
    !/auth_e2e_configured:\s*\$\{\{\s*steps\.auth-e2e-check\.outputs\.configured\s*\}\}/.test(
      yamlText,
    )
  ) {
    errors.push(
      'static-gates must declare output auth_e2e_configured from steps.auth-e2e-check.outputs.configured.',
    );
  }

  if (!/id:\s*auth-e2e-check\b/.test(yamlText)) {
    errors.push('static-gates must include step id auth-e2e-check (credential probe).');
  }

  const authJob = extractJobBlock(yamlText, 'auth-e2e');
  if (!authJob) {
    errors.push('workflow must define job auth-e2e for authenticated Playwright coverage.');
  } else {
    if (
      !/needs:\s*\n\s*- static-gates\b/.test(authJob) &&
      !/needs:\s*\[static-gates\]/.test(authJob)
    ) {
      errors.push('auth-e2e must need static-gates.');
    }
    if (!authJob.includes(`if: ${AUTH_E2E_IF}`)) {
      errors.push(`auth-e2e must use if: ${AUTH_E2E_IF}`);
    }
    if (!/--project=auth-chromium/.test(authJob)) {
      errors.push('auth-e2e must run npx playwright test --project=auth-chromium.');
    }
  }

  const visualJob = extractJobBlock(yamlText, 'visual-a11y');
  if (!visualJob) {
    errors.push('workflow must define job visual-a11y.');
  } else {
    if (/--project=auth-chromium/.test(visualJob)) {
      errors.push('visual-a11y must not run --project=auth-chromium (belongs in auth-e2e).');
    }
    if (/E2E_TEST_EMAIL|E2E_TEST_PASSWORD/.test(visualJob)) {
      errors.push(
        'visual-a11y must not reference E2E_TEST_EMAIL/E2E_TEST_PASSWORD (no silent skip in guest job).',
      );
    }
    if (/exit\s+0/.test(visualJob) && /E2E_TEST/.test(visualJob)) {
      errors.push('visual-a11y must not exit 0 when conditioned on E2E_TEST_* (silent waiver).');
    }
  }

  return errors;
}

function main() {
  const workflowPath = path.join(__dirname, '..', WORKFLOW_REL);
  const yamlText = fs.readFileSync(workflowPath, 'utf8');
  const errors = checkNoE2eSilentWaiver(yamlText);
  if (errors.length === 0) {
    console.log('Authenticated E2E waiver check OK (ui-verify.yml).');
    return;
  }
  console.error(
    `Found ${errors.length} authenticated E2E waiver violation(s) in ${WORKFLOW_REL}:\n`,
  );
  for (const msg of errors) {
    console.error(`  - ${msg}`);
  }
  process.exit(1);
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main();
}
