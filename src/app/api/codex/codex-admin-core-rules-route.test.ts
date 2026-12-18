import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
}));

vi.mock('@/lib/supabase/public-client', () => ({
  createPublicClient: vi.fn(() => null),
}));

vi.mock('@/lib/supabase/session', () => ({
  getSession: vi.fn(),
}));

vi.mock('@/lib/admin', () => ({
  isAdmin: vi.fn(),
}));

import { GET } from './route';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { FakeSupabase } from '@/lib/codex/fake-supabase';
import { getSession } from '@/lib/supabase/session';
import { isAdmin } from '@/lib/admin';

const mockCreateClient = vi.mocked(createClient);
const mockCreateServiceRoleClient = vi.mocked(createServiceRoleClient);
const mockGetSession = vi.mocked(getSession);
const mockIsAdmin = vi.mocked(isAdmin);

describe('GET /api/codex admin coreRules (uncached)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads core_rules from Supabase on every admin includeUnlisted read', async () => {
    let selectCalls = 0;
    mockGetSession.mockResolvedValue({
      user: { uid: 'admin-1', email: 'admin@example.com' },
      error: null,
    });
    mockIsAdmin.mockResolvedValue(true);
    mockCreateClient.mockResolvedValue({} as never);
    mockCreateServiceRoleClient.mockImplementation(() => {
      selectCalls += 1;
      return new FakeSupabase({
        core_rules: [{ id: 'PROGRESSION_PLAYER', data: { baseHealth: selectCalls } }],
      }) as never;
    });

    const url = 'http://localhost/api/codex?collection=coreRules&includeUnlisted=1';
    const first = await GET(new Request(url));
    const second = await GET(new Request(url));

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(selectCalls).toBe(2);
    const body1 = (await first.json()) as {
      coreRules?: { PROGRESSION_PLAYER?: { baseHealth?: number } };
    };
    const body2 = (await second.json()) as {
      coreRules?: { PROGRESSION_PLAYER?: { baseHealth?: number } };
    };
    expect(body1.coreRules?.PROGRESSION_PLAYER?.baseHealth).toBe(1);
    expect(body2.coreRules?.PROGRESSION_PLAYER?.baseHealth).toBe(2);
  });
});
