/**
 * Crafting Session API
 * ====================
 * Get, update, delete single crafting session. Uses Supabase.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/supabase/session';
import { removeUndefined } from '@/lib/utils/object';
import {
  validateJson,
  verifyMutationRequest,
  craftingSessionUpdateSchema,
  resourceIdParamSchema,
  validateRouteParams,
} from '@/lib/api-validation';
import { apiErrorResponse } from '@/lib/api-error';
import { buildRateLimitKey, resolveClientIp, standardLimiter } from '@/lib/rate-limit';
import { projectCraftingSessionPatch } from '@/lib/crafting/crafting-session-persist';
import { resolveRulesVersion, stripClientRulesVersion } from '@/rules/rules-version';
import type { CraftingSession, CraftingSessionData } from '@/types/crafting';
import { reportServerError } from '@/lib/observability';

function toSession(row: {
  id: string;
  data: unknown;
  created_at: string | null;
  updated_at: string | null;
  rules_version?: string | null | undefined;
}): CraftingSession {
  const d = stripClientRulesVersion((row.data as Record<string, unknown>) ?? {});
  return {
    id: row.id,
    data: d as unknown as CraftingSessionData,
    createdAt: row.created_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
    rulesVersion: resolveRulesVersion(row.rules_version),
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const paramResult = await validateRouteParams(params, resourceIdParamSchema);
    if (!paramResult.success) return paramResult.error;
    const { id } = paramResult.data;
    const supabase = await createClient();
    const { data: row, error: dbError } = await supabase
      .from('crafting_sessions')
      .select('id, user_id, data, created_at, updated_at, rules_version')
      .eq('id', id)
      .eq('user_id', user.uid)
      .maybeSingle();

    if (dbError) {
      return apiErrorResponse(
        'Failed to load crafting session',
        500,
        'GET /api/crafting/[id]',
        dbError,
      );
    }

    if (!row) {
      return NextResponse.json({ error: 'Crafting session not found' }, { status: 404 });
    }

    const session = toSession(row);
    return NextResponse.json(session);
  } catch (err) {
    reportServerError('GET /api/crafting/[id]', err, { status: 500 });
    return apiErrorResponse('Failed to load crafting session', 500);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const denied = verifyMutationRequest(request);
    if (denied) return denied;

    const { success } = await standardLimiter.check(
      buildRateLimitKey('craft-patch', { userId: user.uid, ip: resolveClientIp(request.headers) }),
    );
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const paramResult = await validateRouteParams(params, resourceIdParamSchema);
    if (!paramResult.success) return paramResult.error;
    const { id } = paramResult.data;
    const supabase = await createClient();
    const { data: row, error: fetchError } = await supabase
      .from('crafting_sessions')
      .select('id, data')
      .eq('id', id)
      .eq('user_id', user.uid)
      .maybeSingle();

    if (fetchError) {
      return apiErrorResponse(
        'Failed to update crafting session',
        500,
        'PATCH /api/crafting/[id] (fetch)',
        fetchError,
      );
    }

    if (!row) {
      return NextResponse.json({ error: 'Crafting session not found' }, { status: 404 });
    }

    const validation = await validateJson(request, craftingSessionUpdateSchema);
    if (!validation.success) return validation.error;
    const updates = projectCraftingSessionPatch(
      validation.data as Record<string, unknown>,
    ) as Partial<CraftingSessionData>;
    const cleaned = stripClientRulesVersion(removeUndefined(updates as Record<string, unknown>));
    cleaned.updatedAt = new Date().toISOString();

    const current = stripClientRulesVersion((row.data as Record<string, unknown>) ?? {});
    const merged = stripClientRulesVersion({ ...current, ...cleaned });

    const updatePayload: Record<string, unknown> = { data: merged };
    if (merged.status !== undefined) updatePayload.status = merged.status;
    if (merged.item !== undefined) {
      const item = merged.item as {
        name?: string | undefined;
        marketPrice?: number | undefined;
      } | null;
      updatePayload.item_name = item?.name ?? null;
      updatePayload.currency_cost = (merged.materialCost as number) ?? item?.marketPrice ?? null;
    } else if (merged.customBaseItem !== undefined) {
      const custom = merged.customBaseItem as { name?: string | undefined } | null;
      if (updatePayload.item_name === undefined) updatePayload.item_name = custom?.name ?? null;
    } else if (merged.materialCost !== undefined) {
      updatePayload.currency_cost = merged.materialCost;
    }

    const { error: updateErr } = await supabase
      .from('crafting_sessions')
      .update({ ...updatePayload, updated_at: cleaned.updatedAt })
      .eq('id', id)
      .eq('user_id', user.uid);
    if (updateErr) {
      return apiErrorResponse(
        'Failed to update crafting session',
        500,
        'PATCH /api/crafting/[id] (update)',
        updateErr,
      );
    }

    return new NextResponse(null, { status: 204 });
  } catch (err) {
    reportServerError('PATCH /api/crafting/[id]', err, { status: 500 });
    return apiErrorResponse('Failed to update crafting session', 500);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const denied = verifyMutationRequest(_request);
    if (denied) return denied;

    const { success } = await standardLimiter.check(
      buildRateLimitKey('craft-del', { userId: user.uid, ip: resolveClientIp(_request.headers) }),
    );
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const paramResult = await validateRouteParams(params, resourceIdParamSchema);
    if (!paramResult.success) return paramResult.error;
    const { id } = paramResult.data;
    const supabase = await createClient();
    const { data: row, error: fetchError } = await supabase
      .from('crafting_sessions')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.uid)
      .maybeSingle();

    if (fetchError) {
      return apiErrorResponse(
        'Failed to delete crafting session',
        500,
        'DELETE /api/crafting/[id] (fetch)',
        fetchError,
      );
    }

    if (!row) {
      return NextResponse.json({ error: 'Crafting session not found' }, { status: 404 });
    }

    const { error: delErr } = await supabase
      .from('crafting_sessions')
      .delete()
      .eq('id', id)
      .eq('user_id', user.uid);
    if (delErr) {
      return apiErrorResponse(
        'Failed to delete crafting session',
        500,
        'DELETE /api/crafting/[id] (delete)',
        delErr,
      );
    }

    return new NextResponse(null, { status: 204 });
  } catch (err) {
    reportServerError('DELETE /api/crafting/[id]', err, { status: 500 });
    return apiErrorResponse('Failed to delete crafting session', 500);
  }
}
