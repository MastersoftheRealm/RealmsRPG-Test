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

import { POST } from './route';
import { getSession } from '@/lib/supabase/session';
import { createClient } from '@/lib/supabase/server';

const mockGetSession = vi.mocked(getSession);
const mockCreateClient = vi.mocked(createClient);
const REQUEST_ID = '11111111-2222-4333-8444-555555555555';

function makePost(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/encounters', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/encounters clientRequestId (1dfe8wf68eq)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      user: { uid: 'user-1', email: 'user@example.com' },
      error: null,
    });
  });

  it('accepts clientRequestId, strips it from stored data, and replays the same id', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    const maybeSingle = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: { id: REQUEST_ID }, error: null });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({
        insert,
        select: vi.fn(() => ({
          eq: vi.fn().mockReturnThis(),
          maybeSingle,
        })),
      })),
    } as never);

    const first = await POST(
      makePost({ name: 'Retry fight', clientRequestId: REQUEST_ID, combatants: [] }),
    );
    expect(first.status).toBe(200);
    await expect(first.json()).resolves.toEqual({ id: REQUEST_ID });
    expect(insert).toHaveBeenCalledTimes(1);
    const row = insert.mock.calls[0]?.[0] as { id: string; data: Record<string, unknown> };
    expect(row.id).toBe(REQUEST_ID);
    expect(row.data.clientRequestId).toBeUndefined();

    const second = await POST(
      makePost({ name: 'Retry fight', clientRequestId: REQUEST_ID, combatants: [] }),
    );
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toEqual({ id: REQUEST_ID });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('accepts a combatant sourceId that is still local-', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({
        insert,
        select: vi.fn(() => ({
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
      })),
    } as never);

    const response = await POST(
      makePost({
        name: 'Local source fight',
        combatants: [
          {
            id: 'c1',
            name: 'Local fighter',
            sourceId: 'local-11111111-2222-4333-8444-555555555555',
            currentHealth: 8,
            maxHealth: 8,
          },
        ],
      }),
    );
    expect(response.status).toBe(200);
    const row = insert.mock.calls[0]?.[0] as { data: { combatants: Array<{ sourceId: string }> } };
    expect(row.data.combatants[0]?.sourceId).toBe('local-11111111-2222-4333-8444-555555555555');
  });

  it('returns 409 when a 23505 id belongs to another owner', async () => {
    const insert = vi.fn().mockResolvedValue({ error: { code: '23505' } });
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({
        insert,
        select: vi.fn(() => ({
          eq: vi.fn().mockReturnThis(),
          maybeSingle,
        })),
      })),
    } as never);

    const response = await POST(makePost({ name: 'Taken id', clientRequestId: REQUEST_ID }));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: 'Conflict' });
  });
});
