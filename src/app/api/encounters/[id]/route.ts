/**
 * Encounter API
 * ==============
 * Get, update, delete single encounter. Uses Supabase.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/supabase/session';
import { removeUndefined } from '@/lib/utils/object';
import {
  validateJson,
  verifyMutationRequest,
  encounterUpdateSchema,
  resourceIdParamSchema,
  validateRouteParams,
} from '@/lib/api-validation';
import { apiErrorResponse } from '@/lib/api-error';
import { buildRateLimitKey, resolveClientIp, standardLimiter } from '@/lib/rate-limit';
import {
  formatDuplicateCampaignCharacterMessage,
  getDuplicateCampaignCharactersByScope,
} from '@/lib/encounter/unique-campaign-characters';
import { resolveRulesVersion, stripClientRulesVersion } from '@/rules/rules-version';
import type { Encounter } from '@/types/encounter';
import { reportServerError } from '@/lib/observability';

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
      .from('encounters')
      .select('id, user_id, data, created_at, updated_at, rules_version')
      .eq('id', id)
      .eq('user_id', user.uid)
      .maybeSingle();

    if (dbError) {
      return apiErrorResponse('Failed to load encounter', 500, 'GET /api/encounters/[id]', dbError);
    }

    if (!row) {
      return NextResponse.json({ error: 'Encounter not found' }, { status: 404 });
    }

    const d = (row.data as Record<string, unknown>) ?? {};
    const encounter: Encounter = {
      id: row.id,
      name: (d.name as string) || 'Unnamed Encounter',
      description: d.description as string | undefined,
      type: (d.type as Encounter['type']) || 'combat',
      status: (d.status as Encounter['status']) || 'preparing',
      campaignId: d.campaignId as string | undefined,
      combatants: (d.combatants as Encounter['combatants']) || [],
      round: (d.round as number) ?? 0,
      currentTurnIndex: (d.currentTurnIndex as number) ?? -1,
      isActive: (d.isActive as boolean) ?? false,
      applySurprise: (d.applySurprise as boolean) ?? false,
      skillEncounter: d.skillEncounter as Encounter['skillEncounter'],
      createdAt: (d.createdAt as string) ?? row.created_at ?? undefined,
      updatedAt: (d.updatedAt as string) ?? row.updated_at ?? undefined,
      rulesVersion: resolveRulesVersion((row as { rules_version?: unknown }).rules_version),
    };

    return NextResponse.json(encounter);
  } catch (err) {
    reportServerError('GET /api/encounters/[id]', err, { status: 500 });
    return apiErrorResponse('Failed to load encounter', 500);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { success } = await standardLimiter.check(
      buildRateLimitKey('enc-patch', { userId: user.uid, ip: resolveClientIp(request.headers) }),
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
      .from('encounters')
      .select('id, data')
      .eq('id', id)
      .eq('user_id', user.uid)
      .maybeSingle();

    if (fetchError) {
      return apiErrorResponse(
        'Failed to update encounter',
        500,
        'PATCH /api/encounters/[id] (fetch)',
        fetchError,
      );
    }

    if (!row) {
      return NextResponse.json({ error: 'Encounter not found' }, { status: 404 });
    }

    const validation = await validateJson(request, encounterUpdateSchema);
    if (!validation.success) return validation.error;
    const cleaned = stripClientRulesVersion(
      removeUndefined({ ...validation.data } as Record<string, unknown>),
    );
    cleaned.updatedAt = new Date().toISOString();

    const current = stripClientRulesVersion((row.data as Record<string, unknown>) ?? {});
    const merged = stripClientRulesVersion({ ...current, ...cleaned });
    const duplicateReport = getDuplicateCampaignCharactersByScope(merged as Partial<Encounter>);
    const duplicateMessage = formatDuplicateCampaignCharacterMessage(duplicateReport);
    if (duplicateMessage) {
      return NextResponse.json({ error: duplicateMessage }, { status: 400 });
    }

    const updatePayload: Record<string, unknown> = { data: merged };
    if (merged.name !== undefined) updatePayload.name = merged.name;
    if (merged.type !== undefined) updatePayload.type = merged.type;
    if (merged.status !== undefined) updatePayload.status = merged.status;

    const { error: updateErr } = await supabase
      .from('encounters')
      .update(updatePayload)
      .eq('id', id)
      .eq('user_id', user.uid);
    if (updateErr) {
      return apiErrorResponse(
        'Failed to update encounter',
        500,
        'PATCH /api/encounters/[id] (update)',
        updateErr,
      );
    }

    return new NextResponse(null, { status: 204 });
  } catch (err) {
    reportServerError('PATCH /api/encounters/[id]', err, { status: 500 });
    return apiErrorResponse('Failed to update encounter', 500);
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
      buildRateLimitKey('enc-del', { userId: user.uid, ip: resolveClientIp(_request.headers) }),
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
      .from('encounters')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.uid)
      .maybeSingle();

    if (fetchError) {
      return apiErrorResponse(
        'Failed to delete encounter',
        500,
        'DELETE /api/encounters/[id] (fetch)',
        fetchError,
      );
    }

    if (!row) {
      return NextResponse.json({ error: 'Encounter not found' }, { status: 404 });
    }

    const { error: delErr } = await supabase
      .from('encounters')
      .delete()
      .eq('id', id)
      .eq('user_id', user.uid);
    if (delErr) {
      return apiErrorResponse(
        'Failed to delete encounter',
        500,
        'DELETE /api/encounters/[id] (delete)',
        delErr,
      );
    }

    return new NextResponse(null, { status: 204 });
  } catch (err) {
    reportServerError('DELETE /api/encounters/[id]', err, { status: 500 });
    return apiErrorResponse('Failed to delete encounter', 500);
  }
}
