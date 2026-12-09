import { describe, expectTypeOf, it } from 'vitest';
import type { AuthUser } from './auth';

describe('AuthUser', () => {
  it('does not expose emailVerified (A1-025)', () => {
    type AuthUserKeys = keyof AuthUser;
    expectTypeOf<'emailVerified' extends AuthUserKeys ? true : false>().toEqualTypeOf<false>();
  });
});
