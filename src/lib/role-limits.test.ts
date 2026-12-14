import { describe, expect, it } from 'vitest';
import {
  formatCharacterQuotaCount,
  formatRolePolicyLimit,
  ROLE_POLICY_LIMIT_UNLIMITED_SENTINEL,
} from './role-limits';

describe('formatRolePolicyLimit (86e3jzu5u)', () => {
  it('shows Unlimited at the admin sentinel', () => {
    expect(ROLE_POLICY_LIMIT_UNLIMITED_SENTINEL).toBe(9999);
    expect(formatRolePolicyLimit(9999)).toBe('Unlimited');
    expect(formatRolePolicyLimit(10000)).toBe('Unlimited');
  });

  it('shows the numeric value below the sentinel', () => {
    expect(formatRolePolicyLimit(3)).toBe('3');
    expect(formatRolePolicyLimit(9998)).toBe('9998');
  });
});

describe('formatCharacterQuotaCount', () => {
  it('formats current count and role cap with a slash', () => {
    expect(formatCharacterQuotaCount(2, 3)).toBe('2 / 3');
    expect(formatCharacterQuotaCount(2, 6)).toBe('2 / 6');
  });

  it('formats the unlimited sentinel using the existing Unlimited label', () => {
    expect(formatCharacterQuotaCount(2, 9999)).toBe('2 / Unlimited');
  });
});
