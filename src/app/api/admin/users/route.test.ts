import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { rolesMatchingAdminUserSearchQuery } from '@/lib/admin-users-search';
import type { UserRole } from '@/lib/role-limits';

const { captureException } = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureException,
}));

vi.mock('@/lib/admin', () => ({
  requireAdminSession: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({
  buildRateLimitKey: vi.fn(() => 'admin-users-get:test'),
  resolveClientIp: vi.fn(() => '203.0.113.1'),
  retryAfterSecondsFromReset: vi.fn(() => '60'),
  standardLimiter: {
    check: vi.fn(() =>
      Promise.resolve({ success: true, remaining: 29, reset: Date.now() + 60_000 }),
    ),
  },
}));

vi.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: vi.fn(),
}));

import { GET } from './route';
import { requireAdminSession } from '@/lib/admin';
import { PRIVATE_NO_STORE_CACHE_CONTROL } from '@/lib/api/public-cdn-cache';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { standardLimiter } from '@/lib/rate-limit';

const mockRequireAdminSession = vi.mocked(requireAdminSession);
const mockCreateServiceRoleClient = vi.mocked(createServiceRoleClient);
const mockStandardLimiterCheck = vi.mocked(standardLimiter.check);

const ADMIN_ID = 'admin-user-123';

type ProfileRow = {
  id: string;
  username: string | null;
  username_display: string | null;
  email: string | null;
  display_name: string | null;
  role: string;
};

/** Mock-client filter. The route itself filters with `buildAdminUsersOrFilter`. */
function profileMatchesAdminUserSearch(profile: ProfileRow, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  const values = [
    profile.username,
    profile.username_display,
    profile.email,
    profile.display_name,
    profile.id,
  ].filter((v): v is string => Boolean(v));
  if (values.some((v) => v.toLowerCase().includes(q))) return true;
  const roleMatches = rolesMatchingAdminUserSearchQuery(search);
  return roleMatches.length > 0 && roleMatches.includes(profile.role as UserRole);
}

/** Mock-client sort. The route orders in Postgres with `.order('username').order('id')`. */
function compareAdminUserProfilesForListing(
  a: { id: string; username: string | null },
  b: { id: string; username: string | null },
): number {
  const aNull = a.username === null;
  const bNull = b.username === null;
  if (aNull !== bNull) return aNull ? 1 : -1;
  if (aNull && bNull) return a.id.localeCompare(b.id);
  const byName = (a.username ?? '').localeCompare(b.username ?? '');
  if (byName !== 0) return byName;
  return a.id.localeCompare(b.id);
}

function createMockSupabaseAdmin(
  profiles: ProfileRow[] = [],
  error: { message: string; code?: string } | null = null,
  options?: {
    onRange?: (from: number, to: number) => void;
    onOr?: (filter: string) => void;
    onOrder?: (field: string, orderOptions?: { nullsFirst?: boolean }) => void;
    searchNeedle?: string | null;
  },
) {
  const buildQuery = (searchNeedle: string | null) => {
    const sorted = [...profiles].sort(compareAdminUserProfilesForListing);
    const rows = searchNeedle
      ? sorted.filter((row) => profileMatchesAdminUserSearch(row, searchNeedle))
      : sorted;
    const chain = {
      or: vi.fn((filter: string) => {
        options?.onOr?.(filter);
        const needle = options?.searchNeedle !== undefined ? options.searchNeedle : searchNeedle;
        return buildQuery(needle);
      }),
      range: vi.fn((from: number, to: number) => {
        options?.onRange?.(from, to);
        const page = rows.slice(from, to + 1);
        return Promise.resolve({ data: page, error });
      }),
      order: vi.fn((field: string, orderOptions?: { nullsFirst?: boolean }) => {
        options?.onOrder?.(field, orderOptions);
        return chain;
      }),
    };
    return chain;
  };
  return {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnValue(buildQuery(null)),
    })),
  };
}

function makeGetRequest() {
  return new NextRequest('http://localhost/api/admin/users', {
    headers: { 'x-forwarded-for': '203.0.113.1' },
  });
}

async function readJson<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

describe('GET /api/admin/users', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    };
    mockStandardLimiterCheck.mockResolvedValue({
      success: true,
      remaining: 29,
      reset: Date.now() + 60_000,
    });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns 401 when session is missing', async () => {
    mockRequireAdminSession.mockResolvedValue({
      ok: false,
      status: 401,
      body: { error: 'Unauthorized' },
    });

    const response = await GET(makeGetRequest());
    const raw = await response.text();

    const body = JSON.parse(raw) as Record<string, unknown>;

    expect(response.status).toBe(401);
    expect(body).toEqual({ error: 'Unauthorized' });
    expect(body).not.toHaveProperty('email');
    expect(body).not.toHaveProperty('users');
    expect(raw).not.toMatch(/@/);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE_CACHE_CONTROL);
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
  });

  it('returns 403 when the user is authenticated but not admin', async () => {
    mockRequireAdminSession.mockResolvedValue({
      ok: false,
      status: 403,
      body: { error: 'Forbidden' },
    });

    const response = await GET(makeGetRequest());
    const raw = await response.text();

    const body = JSON.parse(raw) as Record<string, unknown>;

    expect(response.status).toBe(403);
    expect(body).toEqual({ error: 'Forbidden' });
    expect(body).not.toHaveProperty('email');
    expect(body).not.toHaveProperty('users');
    expect(raw).not.toMatch(/@/);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE_CACHE_CONTROL);
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
  });

  it('returns user list for an authenticated admin', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: ADMIN_ID });
    mockCreateServiceRoleClient.mockReturnValue(
      createMockSupabaseAdmin([
        {
          id: 'user-1',
          username: 'hero',
          username_display: 'Hero',
          email: 'hero@example.com',
          display_name: 'Hero Player',
          role: 'new_player',
        },
      ]) as never,
    );

    const response = await GET(makeGetRequest());
    const body = await readJson<{
      users: Array<Record<string, unknown>>;
      offset: number;
      limit: number;
      hasMore: boolean;
    }>(response);

    expect(response.status).toBe(200);
    expect(body.users).toEqual([
      {
        id: 'user-1',
        username: 'hero',
        usernameDisplay: 'Hero',
        email: 'hero@example.com',
        displayName: 'Hero Player',
        role: 'new_player',
      },
    ]);
    expect(body.offset).toBe(0);
    expect(body.limit).toBe(100);
    expect(body.hasMore).toBe(false);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE_CACHE_CONTROL);
  });

  it('includes email addresses in the JSON response for an admin', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: ADMIN_ID });
    mockCreateServiceRoleClient.mockReturnValue(
      createMockSupabaseAdmin([
        {
          id: 'user-1',
          username: 'hero',
          username_display: 'Hero',
          email: 'secret@example.com',
          display_name: 'Hero Player',
          role: 'new_player',
        },
      ]) as never,
    );

    const response = await GET(makeGetRequest());
    const body = await readJson<{ users: Array<Record<string, unknown>> }>(response);

    expect(response.status).toBe(200);
    expect(body.users[0]).toMatchObject({ email: 'secret@example.com' });
  });

  it('returns 429 when rate limited', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: ADMIN_ID });
    mockStandardLimiterCheck.mockResolvedValue({
      success: false,
      remaining: 0,
      reset: Date.now() + 60_000,
    });

    const response = await GET(makeGetRequest());

    expect(response.status).toBe(429);
    await expect(readJson(response)).resolves.toEqual({ error: 'Too many requests' });
  });

  it('API-025: caps limit at 100 and applies offset', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: ADMIN_ID });
    let ranged: [number, number] | null = null;
    mockCreateServiceRoleClient.mockReturnValue(
      createMockSupabaseAdmin([], null, {
        onRange: (from, to) => {
          ranged = [from, to];
        },
      }) as never,
    );

    const request = new NextRequest('http://localhost/api/admin/users?limit=500&offset=10', {
      headers: { 'x-forwarded-for': '203.0.113.1' },
    });
    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(ranged).toEqual([10, 109]);
  });

  it('API-025: offset 100 returns user 101+ and server search can find a later user', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: ADMIN_ID });
    const directory = Array.from({ length: 201 }, (_, i) => ({
      id: `uid-${String(i + 1).padStart(4, '0')}`,
      username: `user${String(i + 1).padStart(3, '0')}`,
      username_display: `User ${i + 1}`,
      email: null,
      display_name: `Player ${i + 1}`,
      role: 'new_player',
    }));
    let ranged: [number, number] | null = null;
    mockCreateServiceRoleClient.mockReturnValue(
      createMockSupabaseAdmin(directory, null, {
        onRange: (from, to) => {
          ranged = [from, to];
        },
      }) as never,
    );

    const page2 = await GET(
      new NextRequest('http://localhost/api/admin/users?offset=100&limit=100', {
        headers: { 'x-forwarded-for': '203.0.113.1' },
      }),
    );
    const page2Body = await readJson<{
      users: Array<{ id: string; username: string }>;
      hasMore: boolean;
    }>(page2);
    expect(page2.status).toBe(200);
    expect(ranged).toEqual([100, 199]);
    expect(page2Body.users[0]?.id).toBe('uid-0101');
    expect(page2Body.hasMore).toBe(true);

    let orFilter: string | null = null;
    mockCreateServiceRoleClient.mockReturnValue(
      createMockSupabaseAdmin(directory, null, {
        searchNeedle: 'user150',
        onOr: (filter) => {
          orFilter = filter;
        },
      }) as never,
    );
    const search = await GET(
      new NextRequest('http://localhost/api/admin/users?q=user150', {
        headers: { 'x-forwarded-for': '203.0.113.1' },
      }),
    );
    const searchBody = await readJson<{ users: Array<{ username: string }> }>(search);
    expect(search.status).toBe(200);
    expect(orFilter).toContain('user150');
    expect(searchBody.users.some((u) => u.username === 'user150')).toBe(true);
  });

  it('orders by username NULLS LAST then id and pages without duplicates', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: ADMIN_ID });
    const orderCalls: Array<{ field: string; nullsFirst?: boolean | undefined }> = [];
    const directory: ProfileRow[] = [
      {
        id: 'uid-002',
        username: null,
        username_display: 'B',
        email: null,
        display_name: null,
        role: 'new_player',
      },
      {
        id: 'uid-001',
        username: null,
        username_display: 'A',
        email: null,
        display_name: null,
        role: 'new_player',
      },
      {
        id: 'uid-003',
        username: 'zulu',
        username_display: 'Z',
        email: null,
        display_name: null,
        role: 'new_player',
      },
    ];
    mockCreateServiceRoleClient.mockReturnValue(
      createMockSupabaseAdmin(directory, null, {
        onOrder: (field, orderOptions) => {
          orderCalls.push({ field, nullsFirst: orderOptions?.nullsFirst });
        },
      }) as never,
    );

    const page1 = await readJson<{ users: Array<{ id: string }> }>(
      await GET(
        new NextRequest('http://localhost/api/admin/users?limit=2&offset=0', {
          headers: { 'x-forwarded-for': '203.0.113.1' },
        }),
      ),
    );
    const page2 = await readJson<{ users: Array<{ id: string }> }>(
      await GET(
        new NextRequest('http://localhost/api/admin/users?limit=2&offset=2', {
          headers: { 'x-forwarded-for': '203.0.113.1' },
        }),
      ),
    );

    expect(orderCalls[0]).toEqual({ field: 'username', nullsFirst: false });
    expect(orderCalls[1]).toEqual({ field: 'id', nullsFirst: undefined });
    expect(page1.users.map((u) => u.id)).toEqual(['uid-003', 'uid-001']);
    expect(page2.users.map((u) => u.id)).toEqual(['uid-002']);
    const allIds = [...page1.users, ...page2.users].map((u) => u.id);
    expect(allIds).toEqual(['uid-003', 'uid-001', 'uid-002']);
    expect(new Set(allIds).size).toBe(3);
  });

  it('quotes search literals, matches user id, and role labels in the PostgREST filter', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: ADMIN_ID });
    const cases: Array<{ q: string; check: (filter: string) => void }> = [
      {
        q: 'Doe, Jane',
        check: (filter) => {
          expect(filter).toContain('display_name.ilike."%Doe, Jane%"');
        },
      },
      {
        q: 'O"Brien',
        check: (filter) => {
          expect(filter).toContain('display_name.ilike."%O\\"Brien%"');
        },
      },
      {
        q: '(parens)',
        check: (filter) => expect(filter).toContain('ilike."%(parens)%"'),
      },
      {
        q: 'playtest',
        check: (filter) => expect(filter).toContain('role.in.(playtester)'),
      },
      {
        q: 'uid-abc',
        check: (filter) => expect(filter).toContain('id.ilike."%uid-abc%"'),
      },
    ];

    for (const { q, check } of cases) {
      let orFilter = '';
      mockCreateServiceRoleClient.mockReturnValue(
        createMockSupabaseAdmin(
          [
            {
              id: 'pt-1',
              username: 'pt',
              username_display: 'pt',
              email: null,
              display_name: 'pt',
              role: 'playtester',
            },
          ],
          null,
          {
            searchNeedle: q,
            onOr: (filter) => {
              orFilter = filter;
            },
          },
        ) as never,
      );
      const response = await GET(
        new NextRequest(`http://localhost/api/admin/users?q=${encodeURIComponent(q)}`, {
          headers: { 'x-forwarded-for': '203.0.113.1' },
        }),
      );
      expect(response.status).toBe(200);
      check(orFilter);
    }
  });

  it('finds users by email via server search', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: ADMIN_ID });
    const directory: ProfileRow[] = [
      {
        id: 'user-a',
        username: 'alpha',
        username_display: 'Alpha',
        email: 'findme@example.com',
        display_name: 'A',
        role: 'new_player',
      },
      {
        id: 'user-b',
        username: 'beta',
        username_display: 'Beta',
        email: 'other@example.com',
        display_name: 'B',
        role: 'new_player',
      },
    ];
    let orFilter = '';
    mockCreateServiceRoleClient.mockReturnValue(
      createMockSupabaseAdmin(directory, null, {
        searchNeedle: 'findme@example.com',
        onOr: (filter) => {
          orFilter = filter;
        },
      }) as never,
    );

    const response = await GET(
      new NextRequest('http://localhost/api/admin/users?q=findme%40example.com', {
        headers: { 'x-forwarded-for': '203.0.113.1' },
      }),
    );
    const body = await readJson<{ users: Array<{ email: string }> }>(response);

    expect(response.status).toBe(200);
    expect(orFilter).toContain('email.ilike."%findme@example.com%"');
    expect(body.users).toHaveLength(1);
    expect(body.users[0]?.email).toBe('findme@example.com');
  });

  it('logs only the database error code when the profile query fails', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: ADMIN_ID });
    captureException.mockReset();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://example.ingest.sentry.io/1');
    const secretSearch = 'secret-search-term@example.com';
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockCreateServiceRoleClient.mockReturnValue(
      createMockSupabaseAdmin(
        [],
        { message: `syntax error near ${secretSearch}`, code: 'PGRST301' },
        {
          searchNeedle: secretSearch,
        },
      ) as never,
    );

    const response = await GET(
      new NextRequest(`http://localhost/api/admin/users?q=${encodeURIComponent(secretSearch)}`, {
        headers: { 'x-forwarded-for': '203.0.113.1' },
      }),
    );

    expect(response.status).toBe(500);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0]?.join(' ')).not.toContain(secretSearch);
    await vi.waitFor(() => {
      expect(captureException).toHaveBeenCalledTimes(1);
    });
    const captured = captureException.mock.calls[0]?.[0] as Error;
    expect(captured.message).toBe('GET /api/admin/users query failed [PGRST301]');
    expect(
      `${captured.name} ${captured.message} ${captured.stack ?? ''} ${JSON.stringify(captureException.mock.calls[0]?.[1])}`,
    ).not.toContain(secretSearch);
    consoleError.mockRestore();
    vi.unstubAllEnvs();
  });
});
