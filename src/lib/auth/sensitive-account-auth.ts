import type { User } from '@supabase/supabase-js';
import { assertOAuthDeleteSessionGrant } from '@/lib/auth/oauth-delete-grant.server';
import { createClient } from '@/lib/supabase/server';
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
  const supabase = await createClient();

  if (authUserHasPasswordLogin(authUser)) {
    const password = input.currentPassword ?? '';
    if (password.length === 0) {
      return { ok: false, error: 'Current password is incorrect' };
    }
    const email = authUser.email?.trim();
    if (!email) {
      return { ok: false, error: 'Authentication required' };
    }
    const { error: reauthError } = await supabase.auth.signInWithPassword({ email, password });
    if (reauthError) {
      return { ok: false, error: 'Current password is incorrect' };
    }
    return { ok: true, user: authUser };
  }

  if (input.deleteConfirm !== undefined) {
    if (input.deleteConfirm !== 'DELETE') {
      return { ok: false, error: 'Failed to delete account. Please try again.' };
    }
    if (!authUserHasPasswordLogin(authUser)) {
      const grant = await assertOAuthDeleteSessionGrant(authUser.id, input.oauthDeleteGrantToken);
      if (!grant.ok) return grant;
      return { ok: true, user: authUser };
    }
    return { ok: true, user: authUser };
  }

  return { ok: false, error: 'Current password is incorrect' };
}
