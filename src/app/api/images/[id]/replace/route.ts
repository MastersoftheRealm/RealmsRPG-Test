/**
 * Realms Image Library — replace master file (admin)
 * POST /api/images/[id]/replace  multipart: file
 * Updates Storage object (same or new path), public_url, and consumer image_url caches.
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireLiveAdminSession } from '@/lib/admin';
import { createServiceRoleClient } from '@/lib/supabase/server';
import {
  IMAGE_TOO_LARGE_MESSAGE,
  MAX_IMAGE_MULTIPART_BODY_BYTES,
  readAcceptedImageFile,
} from '@/lib/validate-image';
import { buildRateLimitKey, resolveClientIp, uploadLimiter } from '@/lib/rate-limit';
import { apiErrorResponse } from '@/lib/api-error';
import {
  readFormDataWithLimit,
  resourceIdParamSchema,
  validateRouteParams,
  verifyMutationRequest,
} from '@/lib/api-validation';
import { REALMS_IMAGES_BUCKET, realmsImageStoragePath, withCacheBust } from '@/lib/realms-images';
import { syncRealmsImageCacheUrls } from '@/lib/realms-image-consumers';
import {
  REALMS_IMAGE_SELECT,
  fetchRealmsImageById,
  mapRealmsImageRow,
  type RealmsImageRow,
} from '@/lib/realms-images-server';
import { reportServerError } from '@/lib/observability';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireLiveAdminSession();
  if (!auth.ok) {
    return NextResponse.json(auth.body, { status: auth.status });
  }
  const user = { uid: auth.userId };

  const denied = verifyMutationRequest(request);
  if (denied) return denied;

  const key = buildRateLimitKey('replace-realms-image', {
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
    const paramResult = await validateRouteParams(context.params, resourceIdParamSchema);
    if (!paramResult.success) return paramResult.error;
    const { id } = paramResult.data;

    const body = await readFormDataWithLimit(request, {
      maxBytes: MAX_IMAGE_MULTIPART_BODY_BYTES,
      tooLargeResponse: () =>
        NextResponse.json({ error: IMAGE_TOO_LARGE_MESSAGE }, { status: 400 }),
    });
    if (!body.success) return body.error;

    const formData = body.formData;
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'file required' }, { status: 400 });
    }
    const accepted = await readAcceptedImageFile(file);
    if (!accepted.ok) {
      return NextResponse.json({ error: accepted.error }, { status: accepted.status });
    }

    const supabase = createServiceRoleClient();
    const existing = await fetchRealmsImageById(supabase, id);
    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const ext = accepted.ext;
    const contentType = accepted.mime;
    const nextPath = realmsImageStoragePath(id, ext);
    const previousPath = existing.storagePath;

    const { error: uploadError } = await supabase.storage
      .from(REALMS_IMAGES_BUCKET)
      .upload(nextPath, file, { upsert: true, contentType });

    if (uploadError) {
      return apiErrorResponse(
        'Replace failed',
        500,
        'POST /api/images/[id]/replace (upload)',
        uploadError,
      );
    }

    const {
      data: { publicUrl: baseUrl },
    } = supabase.storage.from(REALMS_IMAGES_BUCKET).getPublicUrl(nextPath);
    const publicUrl = withCacheBust(baseUrl);

    const { data: row, error: updateError } = await supabase
      .from('realms_images')
      .update({
        storage_path: nextPath,
        public_url: publicUrl,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select(REALMS_IMAGE_SELECT)
      .maybeSingle();

    if (updateError || !row) {
      if (previousPath !== nextPath) {
        const { error: removeNewError } = await supabase.storage
          .from(REALMS_IMAGES_BUCKET)
          .remove([nextPath]);
        if (removeNewError) {
          console.warn('[realms-images] new path cleanup failed:', removeNewError.message);
        }
      }
      return apiErrorResponse(
        'Replace failed',
        500,
        'POST /api/images/[id]/replace (update)',
        updateError,
      );
    }

    if (previousPath && previousPath !== nextPath) {
      const { error: removeError } = await supabase.storage
        .from(REALMS_IMAGES_BUCKET)
        .remove([previousPath]);
      if (removeError) {
        console.warn('[realms-images] old path cleanup failed:', removeError.message);
      }
    }

    const synced = await syncRealmsImageCacheUrls(supabase, id, publicUrl);
    if (synced.errors.length > 0) {
      console.warn('[realms-images] cache sync warnings:', synced.errors);
    }

    return NextResponse.json(mapRealmsImageRow(row as RealmsImageRow));
  } catch (err) {
    reportServerError('POST /api/images/[id]/replace', err, { status: 500 });
    return apiErrorResponse('Replace failed', 500);
  }
}
