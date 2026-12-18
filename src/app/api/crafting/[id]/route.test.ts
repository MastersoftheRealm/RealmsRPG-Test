import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/supabase/session', () => ({
  getSession: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/rate-limit')>();
  return {
    ...actual,
    standardLimiter: {
      check: vi.fn(() =>
        Promise.resolve({ success: true, remaining: 29, reset: Date.now() + 60_000 }),
      ),
    },
  };
});

import { GET, PATCH, DELETE } from './route';
import { getSession } from '@/lib/supabase/session';
import { createClient } from '@/lib/supabase/server';
import { standardLimiter } from '@/lib/rate-limit';

const mockGetSession = vi.mocked(getSession);
const mockCreateClient = vi.mocked(createClient);
const mockStandardLimiterCheck = vi.mocked(standardLimiter.check);

const OWNER = { uid: 'owner-user', email: 'owner@example.com' };
const OTHER = { uid: 'other-user', email: 'other@example.com' };

type CraftingRow = {
  id: string;
  user_id: string;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  rules_version?: string | undefined;
};

function makeCraftingRow(id: string, userId: string): CraftingRow {
  return {
    id,
    user_id: userId,
    data: { status: 'planned', item: { name: 'Sword' } },
    created_at: '2026-07-01T12:00:00.000Z',
    updated_at: '2026-07-01T12:00:00.000Z',
  };
}

function createMockSupabase(row: CraftingRow | null) {
  let lastUpdate: Record<string, unknown> | null = null;
  const updateEqCalls: Array<[string, string]> = [];

  const buildSelectChain = () => {
    const eqCalls: [string, string][] = [];
    const chain = {
      eq: vi.fn((col: string, val: string) => {
        eqCalls.push([col, val]);
        return chain;
      }),
      maybeSingle: vi.fn(async () => {
        if (!row) return { data: null, error: null };
        const filters = Object.fromEntries(eqCalls);
        if (filters.id && filters.id !== row.id) return { data: null, error: null };
        if (filters.user_id && filters.user_id !== row.user_id) return { data: null, error: null };
        return { data: row, error: null };
      }),
    };
    return chain;
  };

  const buildUpdateChain = () => {
    const chain = {
      eq: vi.fn((col: string, val: string) => {
        updateEqCalls.push([col, val]);
        return chain;
      }),
      then(
        onFulfilled?: (value: { error: null }) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) {
        return Promise.resolve({ error: null }).then(onFulfilled, onRejected);
      },
    };
    return chain;
  };

  const client = {
    from: vi.fn((table: string) => {
      if (table !== 'crafting_sessions') throw new Error(`Unexpected table: ${table}`);
      return {
        select: vi.fn(() => buildSelectChain()),
        update: vi.fn((payload: Record<string, unknown>) => {
          lastUpdate = payload;
          return buildUpdateChain();
        }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        }),
      };
    }),
    lastUpdate: () => lastUpdate,
    updateEqCalls: () => updateEqCalls,
  };
  return client;
}

function makeGetRequest(id: string) {
  return new NextRequest(`http://localhost/api/crafting/${id}`);
}

function makePatchRequest(id: string, body: Record<string, unknown>) {
  return new NextRequest(`http://localhost/api/crafting/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    body: JSON.stringify(body),
  });
}

function makeDeleteRequest(id: string, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost/api/crafting/${id}`, {
    method: 'DELETE',
    headers: { origin: 'http://localhost', ...headers },
  });
}

async function readJson<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

describe('GET /api/crafting/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when session is missing', async () => {
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });

    const response = await GET(makeGetRequest('craft-1'), {
      params: Promise.resolve({ id: 'craft-1' }),
    });

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('returns 404 for another users crafting session (IDOR — not 403)', async () => {
    const row = makeCraftingRow('craft-private', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OTHER, error: null });
    mockCreateClient.mockResolvedValue(createMockSupabase(row) as never);

    const response = await GET(makeGetRequest('craft-private'), {
      params: Promise.resolve({ id: 'craft-private' }),
    });

    expect(response.status).toBe(404);
    await expect(readJson(response)).resolves.toEqual({ error: 'Crafting session not found' });
  });

  it('returns the crafting session for the owner', async () => {
    const row = makeCraftingRow('craft-owned', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OWNER, error: null });
    mockCreateClient.mockResolvedValue(createMockSupabase(row) as never);

    const response = await GET(makeGetRequest('craft-owned'), {
      params: Promise.resolve({ id: 'craft-owned' }),
    });

    expect(response.status).toBe(200);
    const body = await readJson<{ id: string }>(response);
    expect(body.id).toBe('craft-owned');
  });

  it('exposes rulesVersion and falls back for a legacy crafting row', async () => {
    const stamped = { ...makeCraftingRow('craft-owned', OWNER.uid), rules_version: 'soc-v2' };
    mockGetSession.mockResolvedValue({ user: OWNER, error: null });
    mockCreateClient.mockResolvedValue(createMockSupabase(stamped) as never);

    const stampedResponse = await GET(makeGetRequest('craft-owned'), {
      params: Promise.resolve({ id: 'craft-owned' }),
    });
    const stampedBody = await readJson<{ rulesVersion: string }>(stampedResponse);
    expect(stampedBody.rulesVersion).toBe('soc-v2');

    mockCreateClient.mockResolvedValue(
      createMockSupabase(makeCraftingRow('craft-owned', OWNER.uid)) as never,
    );
    const legacyResponse = await GET(makeGetRequest('craft-owned'), {
      params: Promise.resolve({ id: 'craft-owned' }),
    });
    const legacyBody = await readJson<{ rulesVersion: string }>(legacyResponse);
    expect(legacyBody.rulesVersion).toBe('soc-v1');
  });
});

describe('PATCH /api/crafting/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStandardLimiterCheck.mockResolvedValue({
      success: true,
      remaining: 29,
      reset: Date.now() + 60_000,
    });
  });

  it('returns 401 when session is missing', async () => {
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });

    const response = await PATCH(makePatchRequest('craft-1', { status: 'in_progress' }), {
      params: Promise.resolve({ id: 'craft-1' }),
    });

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('returns 404 when another user tries to update a crafting session (IDOR)', async () => {
    const row = makeCraftingRow('craft-private', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OTHER, error: null });
    mockCreateClient.mockResolvedValue(createMockSupabase(row) as never);

    const response = await PATCH(makePatchRequest('craft-private', { status: 'in_progress' }), {
      params: Promise.resolve({ id: 'craft-private' }),
    });

    expect(response.status).toBe(404);
    await expect(readJson(response)).resolves.toEqual({ error: 'Crafting session not found' });
  });

  it('updates the crafting session for the owner', async () => {
    const row = makeCraftingRow('craft-owned', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OWNER, error: null });
    const supabase = createMockSupabase(row);
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await PATCH(makePatchRequest('craft-owned', { status: 'in_progress' }), {
      params: Promise.resolve({ id: 'craft-owned' }),
    });

    expect(response.status).toBe(204);
    expect(supabase.lastUpdate()?.status).toBe('in_progress');
    expect(supabase.updateEqCalls()).toEqual([
      ['id', 'craft-owned'],
      ['user_id', OWNER.uid],
    ]);
  });

  it('accepts a round-tripped rulesVersion and strips it from stored data', async () => {
    const row = makeCraftingRow('craft-owned', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OWNER, error: null });
    const supabase = createMockSupabase(row);
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await PATCH(
      makePatchRequest('craft-owned', { status: 'in_progress', rulesVersion: 'bogus-v99' }),
      { params: Promise.resolve({ id: 'craft-owned' }) },
    );

    expect(response.status).toBe(204);
    const data = supabase.lastUpdate()?.data as Record<string, unknown> | undefined;
    expect(data?.status).toBe('in_progress');
    expect(data?.rulesVersion).toBeUndefined();
    expect(data?.rules_version).toBeUndefined();
    expect(supabase.lastUpdate()?.rules_version).toBeUndefined();
  });

  it('autosaves bootstrap usesType and usesCount from the client session', async () => {
    const row = makeCraftingRow('craft-owned', OWNER.uid);
    row.data = { ...row.data, status: 'planned', isConsumable: false, isBulk: false, sessions: [] };
    mockGetSession.mockResolvedValue({ user: OWNER, error: null });
    const supabase = createMockSupabase(row);
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await PATCH(
      makePatchRequest('craft-owned', {
        usesType: 'full',
        usesCount: 2,
        isEditingCustomBaseItem: true,
      }),
      { params: Promise.resolve({ id: 'craft-owned' }) },
    );

    expect(response.status).toBe(204);
    const merged = (supabase.lastUpdate()?.data as Record<string, unknown>) ?? {};
    expect(merged.usesType).toBe('full');
    expect(merged.usesCount).toBe(2);
    expect(merged.isEditingCustomBaseItem).toBeUndefined();
  });

  it('returns 400 for unknown crafting update fields without writing', async () => {
    const row = makeCraftingRow('craft-owned', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OWNER, error: null });
    const supabase = createMockSupabase(row);
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await PATCH(
      makePatchRequest('craft-owned', { status: 'in_progress', injected: true }),
      {
        params: Promise.resolve({ id: 'craft-owned' }),
      },
    );

    expect(response.status).toBe(400);
    expect(supabase.lastUpdate()).toBeNull();
  });

  it('returns 400 when the JSON body fails schema validation', async () => {
    const row = makeCraftingRow('craft-owned', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OWNER, error: null });
    mockCreateClient.mockResolvedValue(createMockSupabase(row) as never);

    const response = await PATCH(makePatchRequest('craft-owned', { status: 'not-valid' }), {
      params: Promise.resolve({ id: 'craft-owned' }),
    });

    expect(response.status).toBe(400);
  });
});

describe('DELETE /api/crafting/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStandardLimiterCheck.mockResolvedValue({
      success: true,
      remaining: 29,
      reset: Date.now() + 60_000,
    });
  });

  it('returns 401 when session is missing', async () => {
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });

    const response = await DELETE(makeDeleteRequest('craft-1'), {
      params: Promise.resolve({ id: 'craft-1' }),
    });

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('returns 404 when another user tries to delete a crafting session (IDOR)', async () => {
    const row = makeCraftingRow('craft-private', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OTHER, error: null });
    mockCreateClient.mockResolvedValue(createMockSupabase(row) as never);

    const response = await DELETE(makeDeleteRequest('craft-private'), {
      params: Promise.resolve({ id: 'craft-private' }),
    });

    expect(response.status).toBe(404);
    await expect(readJson(response)).resolves.toEqual({ error: 'Crafting session not found' });
  });

  it('returns 403 for a cross-origin delete', async () => {
    const row = makeCraftingRow('craft-owned', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OWNER, error: null });
    const supabase = createMockSupabase(row);
    mockCreateClient.mockResolvedValue(supabase as never);

    const response = await DELETE(
      makeDeleteRequest('craft-owned', { origin: 'https://evil.example' }),
      { params: Promise.resolve({ id: 'craft-owned' }) },
    );

    expect(response.status).toBe(403);
  });

  it('deletes the crafting session for the owner', async () => {
    const row = makeCraftingRow('craft-owned', OWNER.uid);
    mockGetSession.mockResolvedValue({ user: OWNER, error: null });
    mockCreateClient.mockResolvedValue(createMockSupabase(row) as never);

    const response = await DELETE(makeDeleteRequest('craft-owned'), {
      params: Promise.resolve({ id: 'craft-owned' }),
    });

    expect(response.status).toBe(204);
  });
});
