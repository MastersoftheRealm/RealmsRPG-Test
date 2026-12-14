import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/admin', () => ({
  requireAdminSession: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: vi.fn(),
}));

vi.mock('@/lib/realms-images-server', () => ({
  fetchRealmsImageById: vi.fn(),
}));

vi.mock('@/lib/realms-image-consumers', () => ({
  listRealmsImageUsages: vi.fn(),
}));

vi.mock('@/lib/api-error', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-error')>();
  return {
    ...actual,
    logApiError: vi.fn(),
  };
});

import { GET } from './route';
import { requireAdminSession } from '@/lib/admin';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { fetchRealmsImageById } from '@/lib/realms-images-server';
import { listRealmsImageUsages } from '@/lib/realms-image-consumers';
import { logApiError } from '@/lib/api-error';

const mockRequireAdminSession = vi.mocked(requireAdminSession);
const mockCreateServiceRoleClient = vi.mocked(createServiceRoleClient);
const mockFetchRealmsImageById = vi.mocked(fetchRealmsImageById);
const mockListRealmsImageUsages = vi.mocked(listRealmsImageUsages);
const mockLogApiError = vi.mocked(logApiError);

function makeGetRequest(id: string) {
  return new NextRequest(`http://localhost/api/images/${id}/usage`);
}

async function readJson<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

describe('GET /api/images/[id]/usage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when session is missing', async () => {
    mockRequireAdminSession.mockResolvedValue({
      ok: false,
      status: 401,
      body: { error: 'Unauthorized' },
    });

    const response = await GET(makeGetRequest('img-1'), {
      params: Promise.resolve({ id: 'img-1' }),
    });

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toEqual({ error: 'Unauthorized' });
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
  });

  it('returns 403 when the user is authenticated but not admin', async () => {
    mockRequireAdminSession.mockResolvedValue({
      ok: false,
      status: 403,
      body: { error: 'Forbidden' },
    });

    const response = await GET(makeGetRequest('img-1'), {
      params: Promise.resolve({ id: 'img-1' }),
    });

    expect(response.status).toBe(403);
    await expect(readJson(response)).resolves.toEqual({ error: 'Forbidden' });
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
  });

  it('logs API errors when loading usage throws', async () => {
    mockRequireAdminSession.mockResolvedValue({ ok: true, userId: 'admin-1' });
    mockCreateServiceRoleClient.mockReturnValue({} as never);
    const boom = new Error('boom');
    mockFetchRealmsImageById.mockResolvedValue({
      id: 'img-1',
      name: 'Token',
      categories: [],
      storagePath: 'library/img-1.png',
      publicUrl: 'https://cdn.test/img-1.png',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      createdBy: 'admin',
    });
    mockListRealmsImageUsages.mockRejectedValue(boom);

    const response = await GET(makeGetRequest('img-1'), {
      params: Promise.resolve({ id: 'img-1' }),
    });

    expect(response.status).toBe(500);
    await expect(readJson(response)).resolves.toEqual({ error: 'Failed to load usage' });
    expect(mockLogApiError).toHaveBeenCalledWith('GET /api/images/[id]/usage', boom);
  });
});
