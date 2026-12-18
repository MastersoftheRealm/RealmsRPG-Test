import { describe, expect, it } from 'vitest';
import { accountAvatarInitial } from '@/components/layout/header';

describe('header avatar initial (86e3jx7xy)', () => {
  it('uses email and username fallbacks for the account avatar letter', () => {
    const authUser = { id: 'u1', uid: 'u1', email: 'player@example.com' };
    expect(accountAvatarInitial(null, authUser)).toBe('P');
    expect(
      accountAvatarInitial({ username: 'Ada' }, { id: 'u2', uid: 'u2', email: 'x@y.com' }),
    ).toBe('A');
    expect(accountAvatarInitial(null, null)).toBe('?');
  });
});
