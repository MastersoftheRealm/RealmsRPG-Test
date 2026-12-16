import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OAUTH_DELETE_GRANT_COOKIE } from '@/lib/auth/oauth-delete-grant-core';
import { OAUTH_DELETE_REAUTH_REQUIRED } from '@/lib/auth/oauth-delete-messages';
import { assertOAuthDeleteSessionGrant } from '@/lib/auth/oauth-delete-grant.server';
import { mintOAuthDeleteGrant } from '@/lib/auth/oauth-delete-grant-core';

const mockCookieGet = vi.fn();
const mockAuthGetSession = vi.fn();

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ get: mockCookieGet, delete: vi.fn() })),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getSession: mockAuthGetSession,
    },
  })),
}));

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
});

describe('assertOAuthDeleteSessionGrant', () => {
  it('rejects when the grant targets a different session than the caller', async () => {
    const now = Math.floor(Date.now() / 1000);
    const grant = mintOAuthDeleteGrant('user-1', 'sess-b', now)!;
    mockAuthGetSession.mockResolvedValue({
      data: { session: { access_token: accessToken('sess-a') } },
      error: null,
    });

    await expect(assertOAuthDeleteSessionGrant('user-1', grant)).resolves.toEqual({
      ok: false,
      error: OAUTH_DELETE_REAUTH_REQUIRED,
    });
    expect(mockCookieGet).not.toHaveBeenCalled();
  });

  it('rejects when there is no delete grant after an ordinary session refresh', async () => {
    mockCookieGet.mockReturnValue(undefined);
    mockAuthGetSession.mockResolvedValue({
      data: { session: { access_token: accessToken('sess-a') } },
      error: null,
    });

    await expect(assertOAuthDeleteSessionGrant('user-1')).resolves.toEqual({
      ok: false,
      error: OAUTH_DELETE_REAUTH_REQUIRED,
    });
  });

  it('accepts a grant bound to the current session via explicit token', async () => {
    const now = Math.floor(Date.now() / 1000);
    const grant = mintOAuthDeleteGrant('user-1', 'sess-a', now)!;
    mockAuthGetSession.mockResolvedValue({
      data: { session: { access_token: accessToken('sess-a') } },
      error: null,
    });

    await expect(assertOAuthDeleteSessionGrant('user-1', grant)).resolves.toEqual({ ok: true });
  });

  it('reads the grant from the cookie when no token is passed', async () => {
    const now = Math.floor(Date.now() / 1000);
    mockCookieGet.mockReturnValue({
      name: OAUTH_DELETE_GRANT_COOKIE,
      value: mintOAuthDeleteGrant('user-1', 'sess-a', now),
    });
    mockAuthGetSession.mockResolvedValue({
      data: { session: { access_token: accessToken('sess-a') } },
      error: null,
    });

    await expect(assertOAuthDeleteSessionGrant('user-1')).resolves.toEqual({ ok: true });
  });
});
