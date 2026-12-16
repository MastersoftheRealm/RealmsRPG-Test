import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_RATE_LIMIT_MESSAGE } from '@/lib/auth-errors';
import { mintOAuthDeleteGrant } from '@/lib/auth/oauth-delete-grant-core';
import { OAUTH_DELETE_REAUTH_REQUIRED } from '@/lib/auth/oauth-delete-messages';
import {
  assertSensitiveAccountReauth,
  authUserHasPasswordLogin,
} from '@/lib/auth/sensitive-account-auth';
import type { User } from '@supabase/supabase-js';

const {
  mockRequireLiveUser,
  mockGetSession,
  mockCookieSignInWithPassword,
  mockPublicSignInWithPassword,
  mockPublicSignOut,
  mockCreatePublicClient,
  mockLimiterCheck,
  mockCookieGet,
} = vi.hoisted(() => ({
  mockRequireLiveUser: vi.fn(),
  mockGetSession: vi.fn(),
  mockCookieSignInWithPassword: vi.fn(),
  mockPublicSignInWithPassword: vi.fn(),
  mockPublicSignOut: vi.fn(),
  mockCreatePublicClient: vi.fn(),
  mockLimiterCheck: vi.fn(),
  mockCookieGet: vi.fn(),
}));

vi.mock('@/lib/supabase/session', () => ({
  requireLiveUser: (...args: unknown[]) => mockRequireLiveUser(...args),
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ get: mockCookieGet, delete: vi.fn() })),
}));

vi.mock('@/lib/supabase/public-client', () => ({
  createPublicClient: () => mockCreatePublicClient(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/rate-limit')>();
  return {
    ...actual,
    authActionLimiter: { check: mockLimiterCheck },
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getSession: mockGetSession,
      signInWithPassword: mockCookieSignInWithPassword,
    },
  })),
}));

function passwordUser(): User {
  return {
    id: 'user-1',
    email: 'hero@example.com',
    app_metadata: { provider: 'email' },
    identities: [{ provider: 'email' }],
  } as User;
}

function oauthUser(): User {
  return {
    id: 'user-1',
    email: 'hero@example.com',
    app_metadata: { provider: 'google' },
    identities: [{ provider: 'google' }],
  } as User;
}

function accessToken(sessionId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'user-1', session_id: sessionId })).toString(
    'base64url',
  );
  return `${header}.${payload}.sig`;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.OAUTH_DELETE_GRANT_SIGNING_SECRET = 'dedicated-oauth-delete-grant-signing-secret-key';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  mockRequireLiveUser.mockResolvedValue({
    uid: 'user-1',
    email: 'hero@example.com',
    authUser: passwordUser(),
  });
  mockLimiterCheck.mockResolvedValue({ success: true, remaining: 4, reset: Date.now() + 60_000 });
  mockCreatePublicClient.mockReturnValue({
    auth: {
      signInWithPassword: mockPublicSignInWithPassword,
      signOut: mockPublicSignOut,
    },
  });
  mockPublicSignInWithPassword.mockResolvedValue({ error: null });
  mockPublicSignOut.mockResolvedValue({ error: null });
  mockCookieSignInWithPassword.mockResolvedValue({ error: null });
});

describe('authUserHasPasswordLogin', () => {
  it('detects email/password accounts', () => {
    expect(authUserHasPasswordLogin(passwordUser())).toBe(true);
    expect(authUserHasPasswordLogin(oauthUser())).toBe(false);
  });
});

describe('assertSensitiveAccountReauth', () => {
  it('rejects delete without password for email accounts', async () => {
    const result = await assertSensitiveAccountReauth({ deleteConfirm: 'DELETE' });

    expect(result).toEqual({ ok: false, error: 'Current password is incorrect' });
    expect(mockPublicSignInWithPassword).not.toHaveBeenCalled();
    expect(mockCookieSignInWithPassword).not.toHaveBeenCalled();
  });

  it('forwards the current password verbatim for email re-auth', async () => {
    await assertSensitiveAccountReauth({ currentPassword: '  secret  ' });

    expect(mockPublicSignInWithPassword).toHaveBeenCalledWith({
      email: 'hero@example.com',
      password: '  secret  ',
    });
    expect(mockCookieSignInWithPassword).not.toHaveBeenCalled();
  });

  it('rejects a wrong password for email accounts', async () => {
    mockPublicSignInWithPassword.mockResolvedValue({ error: { message: 'bad' } });

    const result = await assertSensitiveAccountReauth({ currentPassword: 'wrong' });

    expect(result).toEqual({ ok: false, error: 'Current password is incorrect' });
  });

  it('returns rate limit message without calling signInWithPassword when limited', async () => {
    mockLimiterCheck.mockResolvedValue({
      success: false,
      remaining: 0,
      reset: Date.now() + 60_000,
    });

    const result = await assertSensitiveAccountReauth({ currentPassword: 'secret' });

    expect(result).toEqual({ ok: false, error: AUTH_RATE_LIMIT_MESSAGE });
    expect(mockPublicSignInWithPassword).not.toHaveBeenCalled();
    expect(mockCookieSignInWithPassword).not.toHaveBeenCalled();
  });

  it('re-authenticates on the public client and signs out locally without cookie signIn', async () => {
    const result = await assertSensitiveAccountReauth({ currentPassword: 'secret' });

    expect(result).toEqual({ ok: true, user: passwordUser() });
    expect(mockPublicSignOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mockCookieSignInWithPassword).not.toHaveBeenCalled();
  });

  it('returns Authentication required when createPublicClient is null', async () => {
    mockCreatePublicClient.mockReturnValue(null);

    const result = await assertSensitiveAccountReauth({ currentPassword: 'secret' });

    expect(result).toEqual({ ok: false, error: 'Authentication required' });
    expect(mockPublicSignInWithPassword).not.toHaveBeenCalled();
  });

  it('returns ok false when signOut responds with status 500', async () => {
    mockPublicSignOut.mockResolvedValue({ error: { status: 500, message: 'server error' } });

    const result = await assertSensitiveAccountReauth({ currentPassword: 'secret' });

    expect(result).toEqual({ ok: false, error: 'Authentication required' });
  });

  it('accepts typed DELETE for OAuth-only accounts with a session-bound delete grant', async () => {
    const now = Math.floor(Date.now() / 1000);
    const grant = mintOAuthDeleteGrant('user-1', 'sess-a', now);
    mockRequireLiveUser.mockResolvedValue({
      uid: 'user-1',
      email: 'hero@example.com',
      authUser: oauthUser(),
    });
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: accessToken('sess-a') } },
      error: null,
    });

    const result = await assertSensitiveAccountReauth({
      deleteConfirm: 'DELETE',
      oauthDeleteGrantToken: grant ?? undefined,
    });

    expect(result).toEqual({ ok: true, user: oauthUser() });
    expect(mockPublicSignInWithPassword).not.toHaveBeenCalled();
    expect(mockCookieSignInWithPassword).not.toHaveBeenCalled();
  });

  it('rejects OAuth-only delete without a session-bound delete grant', async () => {
    mockRequireLiveUser.mockResolvedValue({
      uid: 'user-1',
      email: 'hero@example.com',
      authUser: oauthUser(),
    });
    mockCookieGet.mockReturnValue(undefined);
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: accessToken('sess-a') } },
      error: null,
    });

    const result = await assertSensitiveAccountReauth({ deleteConfirm: 'DELETE' });

    expect(result).toEqual({ ok: false, error: OAUTH_DELETE_REAUTH_REQUIRED });
  });

  it('rejects email or password changes for OAuth-only accounts', async () => {
    mockRequireLiveUser.mockResolvedValue({
      uid: 'user-1',
      email: 'hero@example.com',
      authUser: oauthUser(),
    });

    const result = await assertSensitiveAccountReauth({ currentPassword: 'n/a' });

    expect(result).toEqual({ ok: false, error: 'Current password is incorrect' });
  });
});
