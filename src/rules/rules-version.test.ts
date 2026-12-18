import { describe, expect, it } from 'vitest';
import {
  FALLBACK_RULES_VERSION,
  resolveRulesVersion,
  stripClientRulesVersion,
} from './rules-version';

describe('resolveRulesVersion', () => {
  it('returns a trimmed non-empty string', () => {
    expect(resolveRulesVersion('  soc-v2  ')).toBe('soc-v2');
  });

  it('falls back for missing, blank, or non-string values', () => {
    expect(resolveRulesVersion(undefined)).toBe(FALLBACK_RULES_VERSION);
    expect(resolveRulesVersion(null)).toBe(FALLBACK_RULES_VERSION);
    expect(resolveRulesVersion('')).toBe(FALLBACK_RULES_VERSION);
    expect(resolveRulesVersion('   ')).toBe(FALLBACK_RULES_VERSION);
    expect(resolveRulesVersion(1)).toBe(FALLBACK_RULES_VERSION);
  });
});

describe('stripClientRulesVersion', () => {
  it('removes camelCase and snake_case stamp keys and leaves other fields', () => {
    expect(
      stripClientRulesVersion({
        name: 'Bolt',
        rulesVersion: 'bogus-v99',
        rules_version: 'bogus-v99',
      }),
    ).toEqual({ name: 'Bolt' });
  });
});
