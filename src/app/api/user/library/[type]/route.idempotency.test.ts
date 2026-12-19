import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/supabase/session', () => ({
  getSession: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/admin', () => ({
  isAdmin: vi.fn(async () => false),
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

import { POST } from './route';
import { getSession } from '@/lib/supabase/session';
import { createClient } from '@/lib/supabase/server';

const mockGetSession = vi.mocked(getSession);
const mockCreateClient = vi.mocked(createClient);
const REQUEST_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const POWER_BODY = {
  name: 'Mind Lance',
  parts: [],
  damage: [],
  composition: { enabled: true },
};

function makeClient(options: {
  owned?: boolean;
  insertError?: { code?: string; message?: string; details?: string } | null;
}) {
  const rpc = vi.fn(async (_name: string, args: Record<string, unknown>) => {
    if (options.insertError) return { data: null, error: options.insertError };
    const row = args.p_row as { id: string };
    return { data: { id: row.id }, error: null };
  });
  const from = vi.fn((table: string) => {
    if (table === 'user_profiles') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: { id: 'user-1', role: 'new_player' },
              error: null,
            })),
          })),
        })),
      };
    }
    return {
      select: vi.fn(() => ({
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({
          data: options.owned ? { id: REQUEST_ID } : null,
          error: null,
        })),
      })),
    };
  });
  return { from, rpc };
}

function makePost(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/user/library/powers', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/user/library/[type] clientRequestId (1dfe8wf68eq)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      user: { uid: 'user-1', email: 'user@example.com' },
      error: null,
    });
  });

  it('strips clientRequestId before validation and replays the owned row without a second insert', async () => {
    const firstClient = makeClient({ owned: false });
    mockCreateClient.mockResolvedValue(firstClient as never);
    const first = await POST(makePost({ ...POWER_BODY, clientRequestId: REQUEST_ID }), {
      params: Promise.resolve({ type: 'powers' }),
    });
    expect(first.status).toBe(200);
    await expect(first.json()).resolves.toEqual({ id: REQUEST_ID });
    expect(firstClient.rpc).toHaveBeenCalledTimes(1);
    const inserted = firstClient.rpc.mock.calls[0]?.[1] as {
      p_row: { id: string; payload?: Record<string, unknown> };
    };
    expect(inserted.p_row.id).toBe(REQUEST_ID);
    expect(JSON.stringify(inserted.p_row)).not.toContain('clientRequestId');

    const replayClient = makeClient({ owned: true });
    mockCreateClient.mockResolvedValue(replayClient as never);
    const second = await POST(makePost({ ...POWER_BODY, clientRequestId: REQUEST_ID }), {
      params: Promise.resolve({ type: 'powers' }),
    });
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toEqual({ id: REQUEST_ID });
    expect(replayClient.rpc).not.toHaveBeenCalled();
  });

  it('returns 403 quota without treating the request as a successful create', async () => {
    const client = makeClient({
      owned: false,
      insertError: {
        code: 'P0001',
        message: 'ROLE_QUOTA_EXCEEDED',
        details: JSON.stringify({
          role: 'new_player',
          resource: 'custom_powers',
          currentCount: 5,
          maxAllowed: 5,
        }),
      },
    });
    mockCreateClient.mockResolvedValue(client as never);
    const response = await POST(makePost({ ...POWER_BODY, clientRequestId: REQUEST_ID }), {
      params: Promise.resolve({ type: 'powers' }),
    });
    expect(response.status).toBe(403);
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe('ROLE_QUOTA_EXCEEDED');
  });
});
