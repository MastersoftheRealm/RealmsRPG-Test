import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const { captureException } = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureException,
}));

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

describe('GET /api/encounters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    captureException.mockReset();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://example.ingest.sentry.io/1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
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
                  id: 'enc-stamped',
                  data: { name: 'Stamped', type: 'combat', status: 'preparing' },
                  name: 'Stamped',
                  type: 'combat',
                  status: 'preparing',
                  rules_version: 'soc-v2',
                },
                {
                  id: 'enc-legacy',
                  data: { name: 'Legacy', type: 'combat', status: 'preparing' },
                  name: 'Legacy',
                  type: 'combat',
                  status: 'preparing',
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
    expect(body.find((row) => row.id === 'enc-stamped')?.rulesVersion).toBe('soc-v2');
    expect(body.find((row) => row.id === 'enc-legacy')?.rulesVersion).toBe('soc-v1');
  });

  it('reports a handled 500 once with a sanitized error', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const dbError = {
      name: 'PostgrestError',
      code: '23505',
      message: 'duplicate key value violates unique constraint',
      details: 'Key (email)=(alice@example.com) already exists.',
      hint: 'secret hint',
      stack: 'fake stack with secret',
    };
    mockGetSession.mockRejectedValue(dbError);

    const response = await GET();

    expect(response.status).toBe(500);
    await expect(readJson(response)).resolves.toEqual({ error: 'Failed to load encounters' });
    expect(consoleError).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(captureException).toHaveBeenCalledTimes(1);
    });
    const captured = captureException.mock.calls[0]?.[0] as Error;
    expect(captured.name).toBe('PostgrestError');
    expect(captured.message).toBe('GET /api/encounters [23505]');
    const dumped = `${captured.name} ${captured.message} ${captured.stack ?? ''} ${JSON.stringify(captureException.mock.calls[0]?.[1])}`;
    expect(dumped).not.toContain('alice@example.com');
    expect(dumped).not.toContain('secret hint');
    expect(dumped).not.toContain('duplicate key');
  });
});

describe('POST /api/encounters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('strips a spoofed rulesVersion from the stored encounter data', async () => {
    mockGetSession.mockResolvedValue({
      user: { uid: 'user-1', email: 'user@example.com' },
      error: null,
    });
    const insert = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({ insert })),
    } as never);

    const response = await POST(
      new NextRequest('http://localhost/api/encounters', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost' },
        body: JSON.stringify({ name: 'New fight', rulesVersion: 'bogus-v99' }),
      }),
    );

    expect(response.status).toBe(200);
    const row = insert.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(row.rules_version).toBeUndefined();
    const data = row.data as Record<string, unknown>;
    expect(data.rulesVersion).toBeUndefined();
    expect(data.rules_version).toBeUndefined();
    expect(data.name).toBe('New fight');
  });
});
