import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/supabase/session', () => ({
  getSession: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/rate-limit')>();
  return {
    ...actual,
    uploadLimiter: {
      check: vi.fn(() =>
        Promise.resolve({ success: true, remaining: 9, reset: Date.now() + 60_000 }),
      ),
    },
  };
});

vi.mock('@/lib/tabletop/server', () => ({
  getSceneAccess: vi.fn(),
  getTabletopState: vi.fn(),
  VTT_MAPS_BUCKET: 'vtt-maps',
}));

import { POST } from './route';
import { getSession } from '@/lib/supabase/session';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { getSceneAccess, getTabletopState } from '@/lib/tabletop/server';

const mockGetSession = vi.mocked(getSession);
const mockCreateClient = vi.mocked(createClient);
const mockCreateServiceRoleClient = vi.mocked(createServiceRoleClient);
const mockGetSceneAccess = vi.mocked(getSceneAccess);
const mockGetTabletopState = vi.mocked(getTabletopState);

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_SIZE = 12 * 1024 * 1024;

function makeVttMapRequest(file: File) {
  const form = new FormData();
  form.set('file', file);
  form.set('sceneId', 'scene-1');
  form.set('width', '10');
  form.set('height', '20');
  const request = new NextRequest('http://localhost/api/upload/vtt-map', {
    method: 'POST',
    headers: { origin: 'http://localhost' },
  });
  vi.spyOn(request, 'formData').mockResolvedValue(form);
  return request;
}

function fileWithDeclaredSize(content: BlobPart, name: string, type: string, size: number): File {
  const file = new File([content], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

async function readJson<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

describe('POST /api/upload/vtt-map', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('map-1');
    mockGetSession.mockResolvedValue({ user: { uid: 'rm-1' }, error: null });
    mockGetSceneAccess.mockResolvedValue({
      scene: { campaignId: 'camp-1' },
      role: 'realm-master',
    } as never);
    mockGetTabletopState.mockResolvedValue({ ok: true } as never);
  });

  it('uploads map bytes detected as PNG when declared type is application/octet-stream', async () => {
    let mapPayload: Record<string, unknown> | undefined;
    const upload = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({
        update: (payload: { map: Record<string, unknown> }) => ({
          eq: async () => {
            mapPayload = payload.map;
            return { error: null };
          },
        }),
      })),
    } as never);
    mockCreateServiceRoleClient.mockReturnValue({
      storage: { from: vi.fn(() => ({ upload })) },
    } as never);

    const response = await POST(
      makeVttMapRequest(new File([PNG_SIGNATURE], 'map.bin', { type: 'application/octet-stream' })),
    );

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toEqual({ ok: true });
    expect(upload).toHaveBeenCalledWith('camp-1/scene-1/map-1.png', expect.any(File), {
      contentType: 'image/png',
      upsert: false,
    });
    expect(mapPayload).toEqual(
      expect.objectContaining({
        contentType: 'image/png',
        storagePath: 'camp-1/scene-1/map-1.png',
      }),
    );
  });

  it('returns 400 when the map exceeds the upload size limit', async () => {
    const upload = vi.fn();
    mockCreateClient.mockResolvedValue({} as never);
    mockCreateServiceRoleClient.mockReturnValue({
      storage: { from: vi.fn(() => ({ upload })) },
    } as never);

    const response = await POST(
      makeVttMapRequest(fileWithDeclaredSize(PNG_SIGNATURE, 'big.png', 'image/png', MAX_SIZE + 1)),
    );

    expect(response.status).toBe(400);
    await expect(readJson(response)).resolves.toEqual({
      error: 'Map image must be less than 12MB',
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('returns 400 when image MIME is spoofed and magic bytes fail validation', async () => {
    const upload = vi.fn();
    mockCreateClient.mockResolvedValue({} as never);
    mockCreateServiceRoleClient.mockReturnValue({
      storage: { from: vi.fn(() => ({ upload })) },
    } as never);

    const response = await POST(
      makeVttMapRequest(
        new File([new TextEncoder().encode('not-a-real-image')], 'fake.png', {
          type: 'image/png',
        }),
      ),
    );

    expect(response.status).toBe(400);
    await expect(readJson(response)).resolves.toEqual({ error: 'Invalid image file' });
    expect(upload).not.toHaveBeenCalled();
  });
});
