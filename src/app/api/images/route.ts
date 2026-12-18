/**
 * Realms Image Library — list (public) + create (admin)
 * GET  /api/images?category=weapon,power&q=dagger
 * POST /api/images  multipart: file, name, categories
 */

import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireLiveAdminSession } from '@/lib/admin';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import {
  IMAGE_TOO_LARGE_MESSAGE,
  MAX_IMAGE_MULTIPART_BODY_BYTES,
  readAcceptedImageFile,
} from '@/lib/validate-image';
import { buildRateLimitKey, resolveClientIp, uploadLimiter } from '@/lib/rate-limit';
import {
  REALMS_IMAGES_BUCKET,
  REALMS_IMAGES_LIST_LIMIT,
  isRealmsImageCategory,
  parseRealmsImageCategories,
  realmsImageStoragePath,
  type RealmsImageCategory,
} from '@/lib/realms-images';
import { apiErrorResponse } from '@/lib/api-error';
import {
  imagesListQuerySchema,
  readFormDataWithLimit,
  validateQuery,
  verifyMutationRequest,
} from '@/lib/api-validation';
import { escapeIlikePattern } from '@/lib/ilike-pattern';
import {
  decodeRealmsImagesListCursor,
  encodeRealmsImagesListCursor,
} from '@/lib/realms-images-list-cursor';
import {
  REALMS_IMAGE_SELECT,
  mapRealmsImageRow,
  replaceImageCategories,
  type RealmsImageRow,
} from '@/lib/realms-images-server';
import { reportServerError } from '@/lib/observability';

export const dynamic = 'force-dynamic';

function parseCategoryFilter(raw: string | null): RealmsImageCategory[] | null {
  if (!raw?.trim()) return [];
  const parts = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const out: RealmsImageCategory[] = [];
  for (const p of parts) {
    if (!isRealmsImageCategory(p)) return null;
    if (!out.includes(p)) out.push(p);
  }
  return out;
}

export async function GET(request: NextRequest) {
  try {
    const queryResult = validateQuery(request, imagesListQuerySchema);
    if (!queryResult.success) return queryResult.error;
    const categories = parseCategoryFilter(queryResult.data.category ?? null);
    if (categories === null) {
      return NextResponse.json({ error: 'Invalid category filter' }, { status: 400 });
    }
    const q = queryResult.data.q?.trim() ?? '';
    const rawCursor = queryResult.data.cursor?.trim();
    const offset = !rawCursor ? 0 : (decodeRealmsImagesListCursor(rawCursor) ?? -1);
    if (rawCursor && offset < 0) {
      return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 });
    }

    // Public reads: cookie-aware anon/authenticated client so RLS governs visibility (SEC audit M3).
    const supabase = await createClient();

    const listSelect =
      categories.length > 0
        ? `${REALMS_IMAGE_SELECT}, filter_cats:realms_image_categories!inner(category)`
        : REALMS_IMAGE_SELECT;

    let query = supabase
      .from('realms_images')
      .select(listSelect)
      .order('name', { ascending: true })
      .order('id', { ascending: true });

    if (categories.length > 0) {
      query = query.in('filter_cats.category', categories);
    }
    if (q) {
      const pattern = `%${escapeIlikePattern(q)}%`;
      query = query.ilike('name', pattern);
    }

    const pageSize = REALMS_IMAGES_LIST_LIMIT;
    const rangeEnd = offset + pageSize;
    const { data, error } = await query.range(offset, rangeEnd);
    if (error) {
      return apiErrorResponse('Failed to list images', 500, 'GET /api/images', error);
    }

    const rows = (data ?? []) as unknown as RealmsImageRow[];
    const hasMore = rows.length > pageSize;
    const pageRows = hasMore ? rows.slice(0, pageSize) : rows;
    const images = pageRows.map(mapRealmsImageRow);
    const nextCursor = hasMore ? encodeRealmsImagesListCursor(offset + pageSize) : null;
    return NextResponse.json({ images, hasMore, nextCursor });
  } catch (err) {
    reportServerError('GET /api/images', err, { status: 500 });
    return apiErrorResponse('Failed to list images', 500);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireLiveAdminSession();
  if (!auth.ok) {
    return NextResponse.json(auth.body, { status: auth.status });
  }
  const user = { uid: auth.userId };

  const denied = verifyMutationRequest(request);
  if (denied) return denied;

  const key = buildRateLimitKey('upload-realms-image', {
    userId: user.uid,
    ip: resolveClientIp(request.headers),
  });
  const { success } = await uploadLimiter.check(key);
  if (!success) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  }

  try {
    const body = await readFormDataWithLimit(request, {
      maxBytes: MAX_IMAGE_MULTIPART_BODY_BYTES,
      tooLargeResponse: () =>
        NextResponse.json({ error: IMAGE_TOO_LARGE_MESSAGE }, { status: 400 }),
    });
    if (!body.success) return body.error;

    const formData = body.formData;
    const file = formData.get('file') as File | null;
    const nameRaw = formData.get('name');
    const name = typeof nameRaw === 'string' ? nameRaw.trim() : '';
    const categories = parseRealmsImageCategories(formData.get('categories'));

    if (!file) {
      return NextResponse.json({ error: 'file required' }, { status: 400 });
    }
    if (!name) {
      return NextResponse.json({ error: 'name required' }, { status: 400 });
    }
    if (categories === null) {
      return NextResponse.json({ error: 'Invalid categories' }, { status: 400 });
    }
    const accepted = await readAcceptedImageFile(file);
    if (!accepted.ok) {
      return NextResponse.json({ error: accepted.error }, { status: accepted.status });
    }
    const mime = accepted.mime;
    const ext = accepted.ext;
    const contentType = mime;
    const imageId = randomUUID();
    const storagePath = realmsImageStoragePath(imageId, ext);

    const supabase = createServiceRoleClient();

    const { error: uploadError } = await supabase.storage
      .from(REALMS_IMAGES_BUCKET)
      .upload(storagePath, file, { upsert: false, contentType });

    if (uploadError) {
      return apiErrorResponse(
        'Upload failed',
        500,
        'POST /api/images (storage upload)',
        uploadError,
      );
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from(REALMS_IMAGES_BUCKET).getPublicUrl(storagePath);

    const { data: row, error: insertError } = await supabase
      .from('realms_images')
      .insert({
        id: imageId,
        name,
        storage_path: storagePath,
        public_url: publicUrl,
        created_by: user.uid,
      })
      .select(REALMS_IMAGE_SELECT)
      .maybeSingle();

    if (insertError || !row) {
      await supabase.storage.from(REALMS_IMAGES_BUCKET).remove([storagePath]);
      return apiErrorResponse('Upload failed', 500, 'POST /api/images (insert)', insertError);
    }

    const cats = await replaceImageCategories(supabase, imageId, categories);
    if (!cats.ok) {
      await supabase.from('realms_images').delete().eq('id', imageId);
      await supabase.storage.from(REALMS_IMAGES_BUCKET).remove([storagePath]);
      return apiErrorResponse('Upload failed', 500, 'POST /api/images (categories)', cats.message);
    }

    return NextResponse.json(
      { ...mapRealmsImageRow(row as RealmsImageRow), categories: [...categories].sort() },
      { status: 201 },
    );
  } catch (err) {
    reportServerError('POST /api/images', err, { status: 500 });
    return apiErrorResponse('Upload failed', 500);
  }
}
