/**
 * Realms Image Library — update meta (admin) / delete (admin)
 * PATCH  /api/images/[id]  { name?, categories? }
 * DELETE /api/images/[id]  — clear refs everywhere, remove storage + row
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireLiveAdminSession } from '@/lib/admin';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { REALMS_IMAGES_BUCKET, parseRealmsImageCategories } from '@/lib/realms-images';
import { apiErrorResponse } from '@/lib/api-error';
import {
  parseValidatedJsonBody,
  realmsImagePatchSchema,
  resourceIdParamSchema,
  readJsonBodyWithLimit,
  validateRouteParams,
  verifyMutationRequest,
} from '@/lib/api-validation';
import { clearRealmsImageRefs } from '@/lib/realms-image-consumers';
import { fetchRealmsImageById, replaceImageCategories } from '@/lib/realms-images-server';
import { reportServerError } from '@/lib/observability';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireLiveAdminSession();
  if (!auth.ok) {
    return NextResponse.json(auth.body, { status: auth.status });
  }

  const denied = verifyMutationRequest(request, { requireJsonBody: true });
  if (denied) return denied;

  try {
    const paramResult = await validateRouteParams(context.params, resourceIdParamSchema);
    if (!paramResult.success) return paramResult.error;
    const { id } = paramResult.data;

    const read = await readJsonBodyWithLimit(request);
    if (!read.success) return read.error;
    const parsed = parseValidatedJsonBody(read.body, realmsImagePatchSchema);
    if (!parsed.success) return parsed.error;
    const body = parsed.data;

    const supabase = createServiceRoleClient();
    const existing = await fetchRealmsImageById(supabase, id);
    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const updatedAt = new Date().toISOString();
    let name = existing.name;
    let categories = existing.categories;

    if (body.name !== undefined) {
      name = body.name.trim();
      const { error } = await supabase
        .from('realms_images')
        .update({ name, updated_at: updatedAt })
        .eq('id', id);
      if (error) {
        return apiErrorResponse('Update failed', 500, 'PATCH /api/images/[id] (name)', error);
      }
    }

    if (body.categories !== undefined) {
      const nextCategories = parseRealmsImageCategories(body.categories);
      if (nextCategories === null) {
        return NextResponse.json({ error: 'Invalid categories' }, { status: 400 });
      }
      const result = await replaceImageCategories(supabase, id, nextCategories);
      if (!result.ok) {
        return apiErrorResponse(
          'Update failed',
          500,
          'PATCH /api/images/[id] (categories)',
          result.message,
        );
      }
      categories = nextCategories;
      if (body.name === undefined) {
        await supabase.from('realms_images').update({ updated_at: updatedAt }).eq('id', id);
      }
    }

    return NextResponse.json({
      id: existing.id,
      name,
      categories: [...categories].sort(),
      storagePath: existing.storagePath,
      publicUrl: existing.publicUrl,
      createdAt: existing.createdAt,
      updatedAt,
      createdBy: existing.createdBy,
    });
  } catch (err) {
    reportServerError('PATCH /api/images/[id]', err, { status: 500 });
    return apiErrorResponse('Update failed', 500);
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireLiveAdminSession();
  if (!auth.ok) {
    return NextResponse.json(auth.body, { status: auth.status });
  }

  const denied = verifyMutationRequest(_request);
  if (denied) return denied;

  try {
    const paramResult = await validateRouteParams(context.params, resourceIdParamSchema);
    if (!paramResult.success) return paramResult.error;
    const { id } = paramResult.data;

    const supabase = createServiceRoleClient();
    const existing = await fetchRealmsImageById(supabase, id);
    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const cleared = await clearRealmsImageRefs(supabase, id);
    if (cleared.errors.length > 0) {
      return apiErrorResponse(
        'Failed to clear all image references',
        500,
        'DELETE /api/images/[id] (clear refs)',
        cleared.errors,
      );
    }

    const { error: storageError } = await supabase.storage
      .from(REALMS_IMAGES_BUCKET)
      .remove([existing.storagePath]);
    if (storageError) {
      console.error('[realms-images] storage remove failed:', storageError);
      // Continue — orphan file is preferable to stuck refs; row still deleted
    }

    const { error: deleteError } = await supabase.from('realms_images').delete().eq('id', id);
    if (deleteError) {
      return apiErrorResponse('Delete failed', 500, 'DELETE /api/images/[id]', deleteError);
    }

    return NextResponse.json({ ok: true, cleared: cleared.cleared });
  } catch (err) {
    reportServerError('DELETE /api/images/[id]', err, { status: 500 });
    return apiErrorResponse('Delete failed', 500);
  }
}
