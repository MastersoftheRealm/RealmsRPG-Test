/**
 * Realms Image Library — usage report (admin)
 * GET /api/images/[id]/usage
 * Lists entities with image_id pointing at this asset (for delete/replace warn UI).
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/admin';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { resourceIdParamSchema, validateRouteParams } from '@/lib/api-validation';
import { apiErrorResponse } from '@/lib/api-error';
import { listRealmsImageUsages } from '@/lib/realms-image-consumers';
import { fetchRealmsImageById } from '@/lib/realms-images-server';
import { reportServerError } from '@/lib/observability';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireAdminSession();
  if (!auth.ok) {
    return NextResponse.json(auth.body, { status: auth.status });
  }

  try {
    const paramResult = await validateRouteParams(context.params, resourceIdParamSchema);
    if (!paramResult.success) return paramResult.error;
    const { id } = paramResult.data;

    const supabase = createServiceRoleClient();
    const image = await fetchRealmsImageById(supabase, id);
    if (!image) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const usages = await listRealmsImageUsages(supabase, id);
    return NextResponse.json({ imageId: id, usages });
  } catch (err) {
    reportServerError('GET /api/images/[id]/usage', err, { status: 500 });
    return apiErrorResponse('Failed to load usage', 500);
  }
}
