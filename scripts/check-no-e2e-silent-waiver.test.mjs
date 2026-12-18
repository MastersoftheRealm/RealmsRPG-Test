import { describe, expect, it } from 'vitest';

import { checkNoE2eSilentWaiver } from './check-no-e2e-silent-waiver.mjs';

const VALID_WORKFLOW = `
jobs:
  static-gates:
    outputs:
      auth_e2e_configured: \${{ steps.auth-e2e-check.outputs.configured }}
    steps:
      - id: auth-e2e-check
        run: echo ok
  visual-a11y:
    steps:
      - run: npm run verify:visual
  auth-e2e:
    needs:
      - static-gates
    if: needs.static-gates.outputs.auth_e2e_configured == 'true'
    steps:
      - run: npx playwright test --project=auth-chromium
`;

describe('checkNoE2eSilentWaiver', () => {
  it('accepts the split-job authenticated E2E layout', () => {
    expect(checkNoE2eSilentWaiver(VALID_WORKFLOW)).toEqual([]);
  });

  it('rejects E2E_OPTIONAL', () => {
    const yaml = `${VALID_WORKFLOW}\n# E2E_OPTIONAL=1`;
    expect(checkNoE2eSilentWaiver(yaml).some((e) => e.includes('E2E_OPTIONAL'))).toBe(true);
  });

  it('rejects missing auth-e2e job', () => {
    const yaml = VALID_WORKFLOW.replace(/\n  auth-e2e:[\s\S]*/, '');
    expect(checkNoE2eSilentWaiver(yaml).some((e) => e.includes('auth-e2e'))).toBe(true);
  });

  it('rejects auth-e2e with wrong if condition', () => {
    const yaml = VALID_WORKFLOW.replace(
      "if: needs.static-gates.outputs.auth_e2e_configured == 'true'",
      'if: always()',
    );
    expect(checkNoE2eSilentWaiver(yaml).some((e) => e.includes('if:'))).toBe(true);
  });

  it('rejects auth-chromium inside visual-a11y', () => {
    const yaml = VALID_WORKFLOW.replace(
      '      - run: npm run verify:visual',
      '      - run: npx playwright test --project=auth-chromium',
    );
    expect(checkNoE2eSilentWaiver(yaml).some((e) => e.includes('visual-a11y must not run'))).toBe(
      true,
    );
  });

  it('rejects silent exit 0 on missing E2E credentials in visual-a11y', () => {
    const yaml = VALID_WORKFLOW.replace(
      '      - run: npm run verify:visual',
      `      - run: |
          if [ -z "$E2E_TEST_EMAIL" ]; then exit 0; fi`,
    );
    expect(
      checkNoE2eSilentWaiver(yaml).some(
        (e) => e.includes('E2E_TEST_EMAIL') || e.includes('silent waiver'),
      ),
    ).toBe(true);
  });
});
