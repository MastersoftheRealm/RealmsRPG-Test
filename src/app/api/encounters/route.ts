/**
 * Encounters API
 * ==============
 * List and create encounters. Uses Supabase.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/supabase/session';
import { removeUndefined } from '@/lib/utils/object';
import { validateJson, encounterCreateSchema } from '@/lib/api-validation';
import { apiErrorResponse } from '@/lib/api-error';
import { buildRateLimitKey, resolveClientIp, standardLimiter } from '@/lib/rate-limit';
import {
  formatDuplicateCampaignCharacterMessage,
  getDuplicateCampaignCharactersByScope,
} from '@/lib/encounter/unique-campaign-characters';
import { resolveRulesVersion, stripClientRulesVersion } from '@/rules/rules-version';
import type { EncounterSummary } from '@/types/encounter';
import { reportServerError } from '@/lib/observability';

type EncounterClient = Awaited<ReturnType<typeof createClient>>;

async function findOwnedEncounterId(
  supabase: EncounterClient,
  userId: string,
  id: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('encounters')
    .select('id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

type Row = {
  id: string;
  data: unknown;
  updated_at: string | null;
  created_at: string | null;
  name?: string | null | undefined;
  type?: string | null | undefined;
  status?: string | null | undefined;
  rules_version?: string | null | undefined;
};

function toSummary(row: Row): EncounterSummary {
  const d = (row.data as Record<string, unknown>) ?? {};
  const combatants = (d.combatants as unknown[]) ?? [];
  const participants =
    (d.skillEncounter as { participants?: unknown[] | undefined })?.participants ?? [];
  return {
    id: row.id,
    name: row.name ?? (d.name as string) ?? 'Unnamed Encounter',
    description: d.description as string | undefined,
    type:
      (row.type as EncounterSummary['type']) ?? (d.type as EncounterSummary['type']) ?? 'combat',
    status:
      (row.status as EncounterSummary['status']) ??
      (d.status as EncounterSummary['status']) ??
      'preparing',
    combatantCount: combatants.length,
    participantCount: participants.length,
    round: (d.round as number) ?? 0,
    updatedAt: row.updated_at ?? undefined,
    createdAt: row.created_at ?? undefined,
    rulesVersion: resolveRulesVersion(row.rules_version),
  };
}

export async function GET() {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = await createClient();
    const { data: rows, error: dbError } = await supabase
      .from('encounters')
      .select('id, data, name, type, status, created_at, updated_at, rules_version')
      .eq('user_id', user.uid)
      .order('updated_at', { ascending: false });

    if (dbError) {
      return apiErrorResponse('Failed to load encounters', 500, 'GET /api/encounters', dbError);
    }

    const summaries: EncounterSummary[] = (rows ?? []).map((r) => toSummary(r as Row));
    return NextResponse.json(summaries);
  } catch (err) {
    reportServerError('GET /api/encounters', err, { status: 500 });
    return apiErrorResponse('Failed to load encounters', 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { success } = await standardLimiter.check(
      buildRateLimitKey('enc-post', { userId: user.uid, ip: resolveClientIp(request.headers) }),
    );
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const validation = await validateJson(request, encounterCreateSchema);
    if (!validation.success) return validation.error;
    const { clientRequestId, ...createFields } = validation.data;
    const data = stripClientRulesVersion(createFields as Record<string, unknown>);
    const duplicateReport = getDuplicateCampaignCharactersByScope(data);
    const duplicateMessage = formatDuplicateCampaignCharacterMessage(duplicateReport);
    if (duplicateMessage) {
      return NextResponse.json({ error: duplicateMessage }, { status: 400 });
    }

    const now = new Date().toISOString();
    const cleaned = stripClientRulesVersion(
      removeUndefined({
        ...data,
        createdAt: now,
        updatedAt: now,
      } as Record<string, unknown>),
    );
    delete cleaned.clientRequestId;

    const supabase = await createClient();
    const id = clientRequestId ?? crypto.randomUUID();
    if (clientRequestId) {
      const replayed = await findOwnedEncounterId(supabase, user.uid, clientRequestId);
      if (replayed) return NextResponse.json({ id: replayed });
    }
    // Build row with id first so the primary key is never omitted (encounters table has no default for id)
    const row = {
      id: id as string,
      user_id: user.uid,
      data: cleaned,
      name: (cleaned.name as string) ?? 'Unnamed Encounter',
      type: (cleaned.type as string) ?? 'combat',
      status: (cleaned.status as string) ?? 'preparing',
      created_at: now,
      updated_at: now,
    };
    const { error: insertErr } = await supabase.from('encounters').insert(row);
    if (insertErr) {
      if (insertErr.code === '23505' && clientRequestId) {
        const owned = await findOwnedEncounterId(supabase, user.uid, clientRequestId);
        if (owned) return NextResponse.json({ id: owned });
        return NextResponse.json({ error: 'Conflict' }, { status: 409 });
      }
      return apiErrorResponse(
        'Failed to create encounter',
        500,
        'POST /api/encounters (insert)',
        insertErr,
      );
    }

    return NextResponse.json({ id });
  } catch (err) {
    reportServerError('POST /api/encounters', err, { status: 500 });
    return apiErrorResponse('Failed to create encounter', 500);
  }
}
