/**
 * Crafting Sessions API
 * =====================
 * List and create crafting sessions. Uses Supabase.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/supabase/session';
import { removeUndefined } from '@/lib/utils/object';
import { validateJson, craftingSessionCreateSchema } from '@/lib/api-validation';
import { apiErrorResponse } from '@/lib/api-error';
import { buildRateLimitKey, resolveClientIp, standardLimiter } from '@/lib/rate-limit';
import { resolveRulesVersion, stripClientRulesVersion } from '@/rules/rules-version';
import type { CraftingSessionSummary, CraftingSessionData } from '@/types/crafting';
import { reportServerError } from '@/lib/observability';

type Row = {
  id: string;
  data: unknown;
  updated_at: string | null;
  created_at: string | null;
  status?: string | null | undefined;
  item_name?: string | null | undefined;
  currency_cost?: number | null | undefined;
  rules_version?: string | null | undefined;
};

function toSummary(row: Row): CraftingSessionSummary {
  const d = (row.data as Record<string, unknown>) ?? {};
  const item = d.item as { name?: string | undefined } | null;
  const currencyCost =
    (row.currency_cost as number) ??
    (d.materialCost as number) ??
    (item && (d.item as { marketPrice?: number | undefined }).marketPrice) ??
    0;
  return {
    id: row.id,
    status:
      (row.status as CraftingSessionSummary['status']) ??
      (d.status as CraftingSessionSummary['status']) ??
      'planned',
    itemName: (row.item_name as string) ?? (item?.name as string) ?? 'No item',
    currencyCost: Number(currencyCost),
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
      .from('crafting_sessions')
      .select('id, data, status, item_name, currency_cost, created_at, updated_at, rules_version')
      .eq('user_id', user.uid)
      .order('updated_at', { ascending: false });

    if (dbError) {
      return apiErrorResponse(
        'Failed to load crafting sessions',
        500,
        'GET /api/crafting',
        dbError,
      );
    }

    const summaries: CraftingSessionSummary[] = (rows ?? []).map((r) => toSummary(r as Row));
    return NextResponse.json(summaries);
  } catch (err) {
    reportServerError('GET /api/crafting', err, { status: 500 });
    return apiErrorResponse('Failed to load crafting sessions', 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { success } = await standardLimiter.check(
      buildRateLimitKey('craft-post', { userId: user.uid, ip: resolveClientIp(request.headers) }),
    );
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const validation = await validateJson(request, craftingSessionCreateSchema);
    if (!validation.success) return validation.error;
    const data = stripClientRulesVersion(
      validation.data as unknown as Record<string, unknown>,
    ) as unknown as CraftingSessionData;

    const now = new Date().toISOString();
    const cleaned = stripClientRulesVersion(
      removeUndefined({
        ...data,
        status: data.status ?? 'planned',
        createdAt: now,
        updatedAt: now,
      } as Record<string, unknown>),
    );

    const item =
      (cleaned.item as { name?: string | undefined; marketPrice?: number | undefined } | null) ??
      null;
    const customBase = cleaned.customBaseItem as { name?: string | undefined } | null | undefined;
    const itemName = item?.name ?? customBase?.name ?? null;
    const currencyCost = (cleaned.materialCost as number) ?? item?.marketPrice ?? null;

    const supabase = await createClient();
    const id = crypto.randomUUID();
    const row = {
      id: id as string,
      user_id: user.uid,
      data: cleaned,
      status: (cleaned.status as string) ?? 'planned',
      item_name: itemName,
      currency_cost: currencyCost,
      created_at: now,
      updated_at: now,
    };
    const { error: insertErr } = await supabase.from('crafting_sessions').insert(row);
    if (insertErr) {
      return apiErrorResponse(
        'Failed to create crafting session',
        500,
        'POST /api/crafting (insert)',
        insertErr,
      );
    }

    return NextResponse.json({ id });
  } catch (err) {
    reportServerError('POST /api/crafting', err, { status: 500 });
    return apiErrorResponse('Failed to create crafting session', 500);
  }
}
