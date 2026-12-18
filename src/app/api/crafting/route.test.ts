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

import { GET, POST } from './route';
import { getSession } from '@/lib/supabase/session';
import { createClient } from '@/lib/supabase/server';

const mockGetSession = vi.mocked(getSession);
const mockCreateClient = vi.mocked(createClient);

async function readJson<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

describe('GET /api/crafting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when session is missing', async () => {
    mockGetSession.mockResolvedValue({ user: null, error: 'No session' });

    const response = await GET();

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('exposes rulesVersion and falls back for a legacy row', async () => {
    mockGetSession.mockResolvedValue({
      user: { uid: 'user-1', email: 'user@example.com' },
      error: null,
    });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'craft-stamped',
                  data: { status: 'planned' },
                  status: 'planned',
                  item_name: 'Sword',
                  currency_cost: 10,
                  rules_version: 'soc-v2',
                },
                {
                  id: 'craft-legacy',
                  data: { status: 'planned' },
                  status: 'planned',
                  item_name: 'Axe',
                  currency_cost: 8,
                },
              ],
              error: null,
            }),
          })),
        })),
      })),
    } as never);

    const response = await GET();
    expect(response.status).toBe(200);
    const body = await readJson<Array<{ id: string; rulesVersion: string }>>(response);
    expect(body.find((row) => row.id === 'craft-stamped')?.rulesVersion).toBe('soc-v2');
    expect(body.find((row) => row.id === 'craft-legacy')?.rulesVersion).toBe('soc-v1');
  });
});

describe('POST /api/crafting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('strips a spoofed rulesVersion from the stored crafting data', async () => {
    mockGetSession.mockResolvedValue({
      user: { uid: 'user-1', email: 'user@example.com' },
      error: null,
    });
    const insert = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({ insert })),
    } as never);

    const response = await POST(
      new NextRequest('http://localhost/api/crafting', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost' },
        body: JSON.stringify({ status: 'planned', rulesVersion: 'bogus-v99' }),
      }),
    );

    expect(response.status).toBe(200);
    const row = insert.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(row.rules_version).toBeUndefined();
    const data = row.data as Record<string, unknown>;
    expect(data.rulesVersion).toBeUndefined();
    expect(data.rules_version).toBeUndefined();
  });
});
