import type { User } from '@supabase/supabase-js';
import { AUTH_RATE_LIMIT_MESSAGE } from '@/lib/auth-errors';
import { assertOAuthDeleteSessionGrant } from '@/lib/auth/oauth-delete-grant.server';
import { authActionLimiter, buildRateLimitKey } from '@/lib/rate-limit';
import { createPublicClient } from '@/lib/supabase/public-client';
import { requireLiveUser } from '@/lib/supabase/session';

export function authUserHasPasswordLogin(user: User): boolean {
  const identities = user.identities ?? [];
  if (identities.some((entry) => entry.provider === 'email')) return true;
  const provider = user.app_metadata?.provider;
  return provider === 'email' || provider === 'password';
}

/** Linked identity only — does not prove the current sign-in was Google. */
export function userHasLinkedGoogleIdentity(user: User): boolean {
  return (user.identities ?? []).some((entry) => entry.provider === 'google');
}

type SensitiveAccountReauthInput = {
  currentPassword?: string | undefined;
  deleteConfirm?: string | undefined;
  oauthDeleteGrantToken?: string | undefined;
};

/** Server-side re-authentication before delete / email / password changes. */
export async function assertSensitiveAccountReauth(
  input: SensitiveAccountReauthInput,
): Promise<{ ok: true; user: User } | { ok: false; error: string }> {
  const { authUser } = await requireLiveUser();

  if (authUserHasPasswordLogin(authUser)) {
    const password = input.currentPassword ?? '';
    if (password.length === 0) {
      return { ok: false, error: 'Current password is incorrect' };
    }
    const email = authUser.email?.trim();
    if (!email) {
      return { ok: false, error: 'Authentication required' };
    }

    const { success } = await authActionLimiter.check(
      buildRateLimitKey('auth-reauth', { userId: authUser.id }),
    );
    if (!success) {
      return { ok: false, error: AUTH_RATE_LIMIT_MESSAGE };
    }

    const publicClient = createPublicClient();
    if (!publicClient) {
      return { ok: false, error: 'Authentication required' };
    }

    const { error: reauthError } = await publicClient.auth.signInWithPassword({ email, password });
    if (reauthError) {
      return { ok: false, error: 'Current password is incorrect' };
    }

    const { error: signOutError } = await publicClient.auth.signOut({ scope: 'local' });
    if (signOutError?.status === 500) {
      return { ok: false, error: 'Authentication required' };
    }

    return { ok: true, user: authUser };
  }

  if (input.deleteConfirm !== undefined) {
    if (input.deleteConfirm !== 'DELETE') {
      return { ok: false, error: 'Failed to delete account. Please try again.' };
    }
    const grant = await assertOAuthDeleteSessionGrant(authUser.id, input.oauthDeleteGrantToken);
    if (!grant.ok) return grant;
    return { ok: true, user: authUser };
  }

  return { ok: false, error: 'Current password is incorrect' };
}
