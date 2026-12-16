import { createHmac, hkdfSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OAUTH_DELETE_GRANT_MAX_AGE_S,
  OAUTH_DELETE_INTENT_MAX_AGE_S,
  accessTokenProvesOAuthSignInInWindow,
  hashPkceCodeVerifier,
  isMyAccountDeleteReauthDestination,
  mintOAuthDeleteGrant,
  mintOAuthDeleteIntent,
  sessionIdFromAccessToken,
  verifyOAuthDeleteGrant,
  verifyOAuthDeleteIntentBinding,
} from '@/lib/auth/oauth-delete-grant-core';

const TEST_SIGNING_SECRET = 'dedicated-oauth-delete-grant-signing-secret-key';
const TEST_SERVICE_ROLE_KEY = 'test-service-role-key-for-oauth-delete-grant';

function buildGrantTokenWithMaterial(
  material: string,
  uid: string,
  sessionId: string,
  nowSec: number,
): string {
  const key = Buffer.from(hkdfSync('sha256', material, '', 'realms-oauth-delete-grant-v1', 32));
  const body = Buffer.from(
    JSON.stringify({
      v: 1,
      uid,
      sid: sessionId,
      exp: nowSec + OAUTH_DELETE_GRANT_MAX_AGE_S,
    }),
  ).toString('base64url');
  const sig = createHmac('sha256', key).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function accessToken(
  sessionId: string,
  sub = 'user-1',
  amr?: { method: string; timestamp: number }[],
): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub, session_id: sessionId, amr })).toString(
    'base64url',
  );
  return `${header}.${payload}.sig`;
}

beforeEach(() => {
  process.env.OAUTH_DELETE_GRANT_SIGNING_SECRET = TEST_SIGNING_SECRET;
  process.env.SUPABASE_SERVICE_ROLE_KEY = TEST_SERVICE_ROLE_KEY;
});

afterEach(() => {
  delete process.env.OAUTH_DELETE_GRANT_SIGNING_SECRET;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  vi.restoreAllMocks();
});

describe('isMyAccountDeleteReauthDestination', () => {
  it('detects the deleteReauth query flag on a sanitized path', () => {
    expect(isMyAccountDeleteReauthDestination('/my-account?deleteReauth=1')).toBe(true);
    expect(isMyAccountDeleteReauthDestination('/my-account')).toBe(false);
    expect(isMyAccountDeleteReauthDestination('/characters')).toBe(false);
  });
});

describe('sessionIdFromAccessToken', () => {
  it('reads session_id from the access token payload', () => {
    expect(sessionIdFromAccessToken(accessToken('sess-a'))).toBe('sess-a');
  });
});

describe('accessTokenProvesOAuthSignInInWindow', () => {
  const iat = 1_700_000_000;

  it('accepts an oauth amr timestamp inside the window', () => {
    const token = accessToken('sess-a', 'user-1', [{ method: 'oauth', timestamp: iat + 30 }]);
    expect(accessTokenProvesOAuthSignInInWindow(token, iat, iat + 60)).toBe(true);
  });

  it('rejects amr timestamps outside the window', () => {
    const token = accessToken('sess-a', 'user-1', [{ method: 'oauth', timestamp: iat - 1 }]);
    expect(accessTokenProvesOAuthSignInInWindow(token, iat, iat + 60)).toBe(false);
  });
});

describe('verifyOAuthDeleteGrant', () => {
  const now = 1_700_000_000;

  it('accepts a grant bound to the same user and session', () => {
    const grant = mintOAuthDeleteGrant('user-1', 'sess-a', now)!;
    expect(verifyOAuthDeleteGrant(grant, 'user-1', 'sess-a', now)).toBe(true);
  });

  it('rejects a grant signed with the service-role key material', () => {
    const forged = buildGrantTokenWithMaterial(TEST_SERVICE_ROLE_KEY, 'user-1', 'sess-a', now);
    expect(verifyOAuthDeleteGrant(forged, 'user-1', 'sess-a', now)).toBe(false);
  });

  it('still verifies a dedicated-secret grant when only SUPABASE_SERVICE_ROLE_KEY changes', () => {
    const grant = mintOAuthDeleteGrant('user-1', 'sess-a', now)!;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'rotated-service-role-key-only';
    expect(verifyOAuthDeleteGrant(grant, 'user-1', 'sess-a', now)).toBe(true);
  });

  it('rejects a tampered grant signature', () => {
    const grant = mintOAuthDeleteGrant('user-1', 'sess-a', now)!;
    const tampered = `${grant}x`;
    expect(verifyOAuthDeleteGrant(tampered, 'user-1', 'sess-a', now)).toBe(false);
  });

  it('rejects a grant for the wrong user', () => {
    const grant = mintOAuthDeleteGrant('user-2', 'sess-a', now)!;
    expect(verifyOAuthDeleteGrant(grant, 'user-1', 'sess-a', now)).toBe(false);
  });

  it('rejects a grant when another session holds a fresh timestamp for the same user', () => {
    const grant = mintOAuthDeleteGrant('user-1', 'sess-b', now)!;
    expect(verifyOAuthDeleteGrant(grant, 'user-1', 'sess-a', now)).toBe(false);
  });

  it('rejects a missing grant (ordinary refresh with no OAuth delete flow)', () => {
    expect(verifyOAuthDeleteGrant(undefined, 'user-1', 'sess-a', now)).toBe(false);
  });

  it('rejects an expired grant', () => {
    const grant = mintOAuthDeleteGrant('user-1', 'sess-a', now - OAUTH_DELETE_GRANT_MAX_AGE_S - 1)!;
    expect(verifyOAuthDeleteGrant(grant, 'user-1', 'sess-a', now)).toBe(false);
  });

  it('does not mint or verify when OAUTH_DELETE_GRANT_SIGNING_SECRET is missing or whitespace', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    delete process.env.OAUTH_DELETE_GRANT_SIGNING_SECRET;
    expect(mintOAuthDeleteGrant('user-1', 'sess-a', now)).toBeNull();
    expect(verifyOAuthDeleteGrant('anything', 'user-1', 'sess-a', now)).toBe(false);
    expect(errorSpy.mock.calls[0]?.[0]).toContain('OAUTH_DELETE_GRANT_SIGNING_SECRET');

    errorSpy.mockClear();
    process.env.OAUTH_DELETE_GRANT_SIGNING_SECRET = '   ';
    expect(mintOAuthDeleteGrant('user-1', 'sess-a', now)).toBeNull();
    expect(verifyOAuthDeleteGrant('anything', 'user-1', 'sess-a', now)).toBe(false);
    expect(errorSpy.mock.calls[0]?.[0]).toContain('OAUTH_DELETE_GRANT_SIGNING_SECRET');
  });
});

describe('verifyOAuthDeleteIntentBinding', () => {
  const now = 1_700_000_000;
  const verifier = 'pkce-verifier-google-flow';

  it('accepts a signed intent bound to the pkce verifier', () => {
    const intent = mintOAuthDeleteIntent(
      'user-1',
      'nonce-abc',
      hashPkceCodeVerifier(verifier),
      now,
    )!;
    expect(verifyOAuthDeleteIntentBinding(intent, verifier, now)?.uid).toBe('user-1');
  });

  it('rejects a verifier that does not match the intent cvh', () => {
    const intent = mintOAuthDeleteIntent(
      'user-1',
      'nonce-abc',
      hashPkceCodeVerifier(verifier),
      now,
    )!;
    expect(verifyOAuthDeleteIntentBinding(intent, 'other-verifier', now)).toBeNull();
  });

  it('rejects a tampered intent body', () => {
    const intent = mintOAuthDeleteIntent(
      'user-1',
      'nonce-abc',
      hashPkceCodeVerifier(verifier),
      now,
    )!;
    expect(verifyOAuthDeleteIntentBinding(`${intent}x`, verifier, now)).toBeNull();
  });

  it('rejects an expired intent', () => {
    const mintedAt = now - OAUTH_DELETE_INTENT_MAX_AGE_S - 5;
    const intent = mintOAuthDeleteIntent(
      'user-1',
      'nonce-abc',
      hashPkceCodeVerifier(verifier),
      mintedAt,
    )!;
    expect(verifyOAuthDeleteIntentBinding(intent, verifier, now)).toBeNull();
  });

  it('rejects a missing intent', () => {
    expect(verifyOAuthDeleteIntentBinding(undefined, verifier, now)).toBeNull();
  });
});
