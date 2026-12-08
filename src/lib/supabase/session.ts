/**
 * Supabase Session Helpers
 * =========================
 * Server-side session utilities.
 */

import type { JwtPayload, User } from '@supabase/supabase-js';
import { createClient } from './server';
import { getVerifiedClaims } from './verified-claims';

interface SessionUser {
  uid: string;
  email?: string | undefined;
  name?: string | undefined;
}

function claimString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

type SessionIdentityParts = {
  id: string | undefined;
  email: string | undefined;
  user_metadata: Record<string, unknown> | undefined;
};

/**
 * Identity is `sub` / user id only. Name is a display field from `user_metadata`
 * — not used for authorization.
 */
function sessionUserFromIdentity(parts: SessionIdentityParts): SessionUser | null {
  const uid = claimString(parts.id);
  if (!uid) return null;
  const meta = parts.user_metadata;
  return {
    uid,
    email: claimString(parts.email),
    name: claimString(meta?.full_name) ?? claimString(meta?.name),
  };
}

function sessionUserFromClaims(claims: JwtPayload | null | undefined): SessionUser | null {
  const meta = claims?.user_metadata as Record<string, unknown> | undefined;
  return sessionUserFromIdentity({
    id: claimString(claims?.sub),
    email: claimString(claims?.email),
    user_metadata: meta,
  });
}

/**
 * Get the current session user.
 * Verifies the access token locally (`getClaims`) instead of calling Auth's
 * `/user` endpoint on every request. A revoked or banned session stays valid
 * until the access token expires — sensitive writes use `requireLiveUser`.
 */
export async function getSession(): Promise<{
  user: SessionUser | null;
  error: string | null;
}> {
  try {
    const supabase = await createClient();
    const { claims, error } = await getVerifiedClaims(supabase);
    if (error) {
      return { user: null, error: error.message };
    }
    return { user: sessionUserFromClaims(claims), error: null };
  } catch (err) {
    console.error('Error getting session:', err);
    return { user: null, error: 'Invalid session' };
  }
}

/**
 * Require auth — throws if not authenticated.
 * Uses the local token check. High-assurance writes use `requireLiveUser`.
 */
export async function requireAuth(): Promise<SessionUser> {
  const { user, error } = await getSession();
  if (!user) {
    throw new Error(error ?? 'Authentication required');
  }
  return user;
}

/**
 * Confirm the caller with Auth's `/user` endpoint.
 * Use this only for high-assurance writes (account deletion, admin mutations
 * that run with the service role, and email or privilege changes). Ordinary
 * reads stay on `getSession` / `getClaims`, which do not notice a revoked or
 * banned session until the access token expires.
 */
export async function requireLiveUser(): Promise<SessionUser & { authUser: User }> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  const user = data.user
    ? sessionUserFromIdentity({
        id: claimString(data.user.id),
        email: claimString(data.user.email),
        user_metadata: data.user.user_metadata as Record<string, unknown> | undefined,
      })
    : null;
  if (error || !user || !data.user) {
    throw new Error('Authentication required');
  }
  return { ...user, authUser: data.user };
}
