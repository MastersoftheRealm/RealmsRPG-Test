import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/admin', () => ({
  requireAdminSession: vi.fn(),
  requireLiveAdminSession: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { GET, POST, PATCH, DELETE } from './route';
import { requireAdminSession, requireLiveAdminSession } from '@/lib/admin';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { FakeSupabase } from '@/lib/codex/fake-supabase';

const mockRequireAdminSession = vi.mocked(requireAdminSession);
const mockRequireLiveAdminSession = vi.mocked(requireLiveAdminSession);
const mockCreateServiceRoleClient = vi.mocked(createServiceRoleClient);

function enhancedDb(rows: Record<string, unknown>[] = []): FakeSupabase {
  const db = new FakeSupabase({ official_enhanced_items: rows });
  mockCreateServiceRoleClient.mockReturnValue(db as never);
  return db;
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
    enhancedDb();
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
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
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
    const db = enhancedDb([]);

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toEqual([]);
    expect(db.rpcCalls).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'rules_release_admin_rows' })]),
    );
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

  it('POST returns 409 with the release-required message when insert is refused', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({ ok: true, userId: 'admin-user-123' });
    const db = enhancedDb();
    db.nextWriteError = {
      message: 'RULES_RELEASE_REQUIRED: official_enhanced_items INSERT blocked',
      code: 'PGR01',
    };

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
        'Rule content can only change through a draft release. Save the edit to the open draft, then submit, approve, and release it.',
    });
  });

  it('PATCH returns 409 with the release-required message when update is refused', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({ ok: true, userId: 'admin-user-123' });
    const db = enhancedDb([
      { id: ENHANCED_ITEM_ID, name: 'Spark Blade', uses_type: 'permanent', uses_count: null },
    ]);
    db.nextWriteError = {
      message: 'RULES_RELEASE_REQUIRED: official_enhanced_items UPDATE blocked',
      code: 'PGR01',
    };

    const response = await PATCH(makePatchRequest());
    expect(response.status).toBe(409);
    await expect(readJson(response)).resolves.toEqual({
      error:
        'Rule content can only change through a draft release. Save the edit to the open draft, then submit, approve, and release it.',
    });
  });

  it('DELETE returns 409 with the release-required message when delete is refused', async () => {
    mockRequireLiveAdminSession.mockResolvedValue({ ok: true, userId: 'admin-user-123' });
    const db = enhancedDb([{ id: ENHANCED_ITEM_ID, name: 'Spark Blade' }]);
    db.nextWriteError = {
      message: 'RULES_RELEASE_REQUIRED: official_enhanced_items DELETE blocked',
      code: 'PGR01',
    };

    const response = await DELETE(makeDeleteRequest());
    expect(response.status).toBe(409);
    await expect(readJson(response)).resolves.toEqual({
      error:
        'Rule content can only change through a draft release. Save the edit to the open draft, then submit, approve, and release it.',
    });
  });
});
