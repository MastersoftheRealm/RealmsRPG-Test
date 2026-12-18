import { describe, expect, it } from 'vitest';
import { mapRulesReleaseError } from './rules-release-error';

describe('mapRulesReleaseError', () => {
  it('maps a direct content write refusal', () => {
    expect(
      mapRulesReleaseError(
        { code: 'PGR01', message: 'RULES_RELEASE_REQUIRED: codex_parts UPDATE blocked' },
        'fallback',
      ),
    ).toBe(
      'Rule content can only change through a draft release. Save the edit to the open draft, then submit, approve, and release it.',
    );
  });

  it('maps a locked numeric release', () => {
    expect(
      mapRulesReleaseError(
        { code: 'PGR01', message: 'RULES_PUBLISH_GUARD: numeric release blocked' },
        'fallback',
      ),
    ).toBe(
      'Number or rules changes are locked until players can accept or defer rules updates. Text and typo fixes can still be released.',
    );
  });

  it('maps an optimistic-lock conflict', () => {
    expect(
      mapRulesReleaseError(
        { code: 'PGR02', message: 'RULES_RELEASE_STATE: draft row changed' },
        'fallback',
      ),
    ).toBe('This entity changed since you opened it. Reload the page and reapply your edit.');
  });
});
