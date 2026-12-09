import type { JwtPayload, User } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetUser,
  mockGetVerifiedClaims,
  mockPublicSignInWithPassword,
  mockPublicSignOut,
  mockCreatePublicClient,
  mockLimiterCheck,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockGetVerifiedClaims: vi.fn(),
  mockPublicSignInWithPassword: vi.fn(),
  mockPublicSignOut: vi.fn(),
  mockCreatePublicClient: vi.fn(),
  mockLimiterCheck: vi.fn(),
}));

vi.mock('./server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('./verified-claims', () => ({
  getVerifiedClaims: (...args: unknown[]) => mockGetVerifiedClaims(...args),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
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

import { assertSensitiveAccountReauth } from '@/lib/auth/sensitive-account-auth';
import { getSession, requireLiveUser } from './session';

const AUTH_USER = {
  id: 'user-1',
  email: 'player@example.com',
  email_confirmed_at: '2026-01-01T00:00:00Z',
  app_metadata: { provider: 'email' },
  identities: [{ provider: 'email' }],
  user_metadata: {
    full_name: 'Player One',
    avatar_url: 'https://example.com/a.png',
    email_verified: true,
  },
} as unknown as User;

const CLAIMS = {
  sub: 'user-1',
  email: 'player@example.com',
  email_confirmed_at: '2026-01-01T00:00:00Z',
  user_metadata: AUTH_USER.user_metadata,
} as unknown as JwtPayload;

describe('session live user parity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetVerifiedClaims.mockResolvedValue({ claims: CLAIMS, error: null });
    mockGetUser.mockResolvedValue({ data: { user: AUTH_USER }, error: null });
    mockLimiterCheck.mockResolvedValue({ success: true, remaining: 4, reset: Date.now() + 60_000 });
    mockCreatePublicClient.mockReturnValue({
      auth: {
        signInWithPassword: mockPublicSignInWithPassword,
        signOut: mockPublicSignOut,
      },
    });
    mockPublicSignInWithPassword.mockResolvedValue({ error: null });
    mockPublicSignOut.mockResolvedValue({ error: null });
  });

  it('getSession and requireLiveUser return the same user for one identity', async () => {
    const { user: sessionUser } = await getSession();
    const liveUser = await requireLiveUser();

    expect(sessionUser).toEqual({
      uid: 'user-1',
      email: 'player@example.com',
      name: 'Player One',
    });
    expect(liveUser).toMatchObject({
      uid: 'user-1',
      email: 'player@example.com',
      name: 'Player One',
      authUser: AUTH_USER,
    });
  });

  it('assertSensitiveAccountReauth calls auth.getUser once', async () => {
    await assertSensitiveAccountReauth({ currentPassword: 'secret' });

    expect(mockGetUser).toHaveBeenCalledTimes(1);
  });
});
