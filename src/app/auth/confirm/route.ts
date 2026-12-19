/**
 * Supabase Auth Confirm
 * =====================
 * Email confirmation and password recovery land here.
 * PKCE links (the default for @supabase/ssr) arrive with ?code=.
 * Token-hash links arrive with ?token_hash=&type=.
 */

import type { EmailOtpType, User } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createUserProfileAction } from '@/app/(auth)/actions';
import { buildAuthRedirectUrl } from '@/lib/auth-redirect';
import { sanitizeAuthConfirmNext } from '@/lib/safe-redirect';
import { createClient } from '@/lib/supabase/server';

const ALLOWED_EMAIL_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

function getUsernameFromUser(user: User): string | undefined {
  const meta = user.user_metadata ?? {};
  const display = meta.username_display ?? meta.username;
  if (typeof display === 'string' && display.trim()) return display.trim();
  return undefined;
}

async function createProfileFromConfirmedUser(user: User): Promise<void> {
  const result = await createUserProfileAction({
    uid: user.id,
    email: user.email ?? '',
    username: getUsernameFromUser(user),
    displayName: undefined,
  });
  if (!result.success) {
    console.error('Auth confirm profile error:', result.error);
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const code = searchParams.get('code');
  const redirectTo = sanitizeAuthConfirmNext(searchParams.get('next'));
  const failureRedirect = NextResponse.redirect(
    buildAuthRedirectUrl(request, '/login?error=confirm', { sanitizeUserRedirect: false }),
  );

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error('Auth confirm error: Supabase env is not configured');
    return failureRedirect;
  }

  if (!code && !(tokenHash && type)) {
    return failureRedirect;
  }

  const successRedirect = NextResponse.redirect(
    buildAuthRedirectUrl(request, redirectTo, { sanitizeUserRedirect: false }),
  );
  const supabase = await createClient({ response: successRedirect });

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) {
      console.error('Auth confirm error:', error);
      return failureRedirect;
    }
    await createProfileFromConfirmedUser(data.user);
    return successRedirect;
  }

  if (!type || !ALLOWED_EMAIL_OTP_TYPES.has(type)) {
    return failureRedirect;
  }

  const { data, error } = await supabase.auth.verifyOtp({
    type,
    token_hash: tokenHash as string,
  });
  if (error || !data.user) {
    console.error('Auth confirm error:', error);
    return failureRedirect;
  }
  await createProfileFromConfirmedUser(data.user);
  return successRedirect;
}
