import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/admin', () => ({
  requireAdminSession: vi.fn(),
  requireLiveAdminSession: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

import { GET, POST, PATCH, DELETE } from './route';
import { requireAdminSession, requireLiveAdminSession } from '@/lib/admin';
import { createClient } from '@/lib/supabase/server';

const mockRequireAdminSession = vi.mocked(requireAdminSession);
const mockRequireLiveAdminSession = vi.mocked(requireLiveAdminSession);
const mockCreateClient = vi.mocked(createClient);

function createListSupabase() {
  return {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({ data: [], error: null }),
      }),
    })),
  };
}

function makePostRequest() {
  return new NextRequest('http://localhost/api/official/enhanced-items', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    body: JSON.stringify({ name: 'Spark Blade' }),
  });
}

const ENHANCED_ITEM_ID = '11111111-1111-4111-8111-111111111111';

function makePatchRequest() {
  return new NextRequest(`http://localhost/api/official/enhanced-items?id=${ENHANCED_ITEM_ID}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    body: JSON.stringify({ name: 'Stolen' }),
  });
}

function makeDeleteRequest() {
  return new NextRequest(`http://localhost/api/official/enhanced-items?id=${ENHANCED_ITEM_ID}`, {
    method: 'DELETE',
    headers: { origin: 'http://localhost' },
  });
}

async function readJson<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

describe('/api/official/enhanced-items (admin-only)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET returns 401 when session is missing', async () => {
    mockRequireAdminSession.mockResolvedValue({
      ok: false,
      status: 401,
      body: { error: 'Unauthorized' },
    });

    const response = await GET();

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('GET returns 403 when the user is authenticated but not admin', async () => {
    mockRequireAdminSession.mockResolvedValue({
      ok: false,
      status: 403,
      body: { error: 'Forbidden' },
    });

    const response = await GET();

    expect(response.status).toBe(403);
    await expect(readJson(response)).resolves.toEqual({ error: 'Forbidden' });
  });

  it('GET returns official enhanced items for an authenticated admin', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: 'admin-user-123' });
    mockCreateClient.mockResolvedValue(createListSupabase() as never);

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toEqual([]);
  });

  it('POST returns 401 when session is missing', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({
      ok: false,
      status: 401,
      body: { error: 'Unauthorized' },
    });

    const response = await POST(makePostRequest());

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('POST returns 403 when the user is authenticated but not admin', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({
      ok: false,
      status: 403,
      body: { error: 'Forbidden' },
    });

    const response = await POST(makePostRequest());

    expect(response.status).toBe(403);
    await expect(readJson(response)).resolves.toEqual({ error: 'Forbidden' });
  });

  it('PATCH returns 401 when session is missing', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({
      ok: false,
      status: 401,
      body: { error: 'Unauthorized' },
    });

    const response = await PATCH(makePatchRequest());

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('PATCH returns 403 when the user is authenticated but not admin', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({
      ok: false,
      status: 403,
      body: { error: 'Forbidden' },
    });

    const response = await PATCH(makePatchRequest());

    expect(response.status).toBe(403);
    await expect(readJson(response)).resolves.toEqual({ error: 'Forbidden' });
  });

  it('DELETE returns 401 when session is missing', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({
      ok: false,
      status: 401,
      body: { error: 'Unauthorized' },
    });

    const response = await DELETE(makeDeleteRequest());

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('DELETE returns 403 when the user is authenticated but not admin', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({
      ok: false,
      status: 403,
      body: { error: 'Forbidden' },
    });

    const response = await DELETE(makeDeleteRequest());

    expect(response.status).toBe(403);
    await expect(readJson(response)).resolves.toEqual({ error: 'Forbidden' });
  });

  it('POST returns 409 with the locked message when insert hits the publish guard', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({ ok: true, userId: 'admin-user-123' });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({
        insert: vi.fn(async () => ({
          error: {
            message: 'RULES_PUBLISH_GUARD: official_enhanced_items INSERT blocked',
            code: 'PGR01',
          },
        })),
      })),
    } as never);

    const request = new NextRequest('http://localhost/api/official/enhanced-items', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({
        name: 'Spark Blade',
        powerEnergy: 4,
        usesType: 'permanent',
        baseItemSource: 'codex',
        baseItemName: 'Longsword',
        powerSource: 'official',
        powerId: 'p1',
        powerName: 'Spark',
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(409);
    await expect(readJson(response)).resolves.toEqual({
      error:
        'Number or rules changes are locked until players can accept or defer rules updates. Text and typo fixes can still be saved.',
    });
  });

  it('PATCH returns 409 with the locked message when update hits the publish guard', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({ ok: true, userId: 'admin-user-123' });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: { uses_type: 'permanent', uses_count: null },
              error: null,
            })),
          })),
        })),
        update: vi.fn(() => ({
          eq: vi.fn(async () => ({
            error: {
              message: 'RULES_PUBLISH_GUARD: official_enhanced_items UPDATE blocked',
              code: 'PGR01',
            },
          })),
        })),
      })),
    } as never);

    const response = await PATCH(makePatchRequest());
    expect(response.status).toBe(409);
    await expect(readJson(response)).resolves.toEqual({
      error:
        'Number or rules changes are locked until players can accept or defer rules updates. Text and typo fixes can still be saved.',
    });
  });

  it('DELETE returns 409 with the locked message when delete hits the publish guard', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({ ok: true, userId: 'admin-user-123' });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({
        delete: vi.fn(() => ({
          eq: vi.fn(async () => ({
            error: {
              message: 'RULES_PUBLISH_GUARD: official_enhanced_items DELETE blocked',
              code: 'PGR01',
            },
          })),
        })),
      })),
    } as never);

    const response = await DELETE(makeDeleteRequest());
    expect(response.status).toBe(409);
    await expect(readJson(response)).resolves.toEqual({
      error:
        'Number or rules changes are locked until players can accept or defer rules updates. Text and typo fixes can still be saved.',
    });
  });
});
