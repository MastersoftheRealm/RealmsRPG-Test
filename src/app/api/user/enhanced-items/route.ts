/**
 * User Enhanced Items API
 * =======================
 * List and create enhanced equipment (base item + power) saved from crafting.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/supabase/session';
import { validateJson, enhancedItemCreateSchema } from '@/lib/api-validation';
import { apiErrorResponse } from '@/lib/api-error';
import { buildRateLimitKey, resolveClientIp, standardLimiter } from '@/lib/rate-limit';
import { resolveRulesVersion, stripClientRulesVersion } from '@/rules/rules-version';
import type { UserEnhancedItem } from '@/types/crafting';

export async function GET() {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = await createClient();
    const { data: rows, error: dbError } = await supabase
      .from('user_enhanced_items')
      .select('id, data, name, created_at, updated_at, rules_version')
      .eq('user_id', user.uid)
      .order('updated_at', { ascending: false });
    if (dbError) throw dbError;

    const items: UserEnhancedItem[] = (rows ?? []).map((r) => {
      const d = ((r as { data?: unknown | undefined }).data as Record<string, unknown>) ?? {};
      return {
        id: (r as { id: string }).id,
        name: (r as { name?: string | undefined }).name ?? (d.name as string) ?? 'Enhanced item',
        baseItem: d.baseItem as UserEnhancedItem['baseItem'],
        powerRef: d.powerRef as UserEnhancedItem['powerRef'],
        description: d.description as string | undefined,
        currencyCost: d.currencyCost as number | undefined,
        rarity: d.rarity as string | undefined,
        usesType: d.usesType as string | undefined,
        usesCount: d.usesCount as number | undefined,
        potency: d.potency as number | undefined,
        createdAt: (r as { created_at?: string | undefined }).created_at ?? undefined,
        updatedAt: (r as { updated_at?: string | undefined }).updated_at ?? undefined,
        rulesVersion: resolveRulesVersion((r as { rules_version?: unknown }).rules_version),
      };
    });

    return NextResponse.json(items);
  } catch (err) {
    return apiErrorResponse(
      'Failed to load enhanced items',
      500,
      'GET /api/user/enhanced-items',
      err,
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { success } = await standardLimiter.check(
      buildRateLimitKey('enhanced-post', {
        userId: user.uid,
        ip: resolveClientIp(request.headers),
      }),
    );
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const validation = await validateJson(request, enhancedItemCreateSchema);
    if (!validation.success) return validation.error;
    const body = stripClientRulesVersion(validation.data as Record<string, unknown>);

    const name = body.name as string;
    const data = {
      baseItem: body.baseItem,
      powerRef: body.powerRef,
      description: body.description,
      currencyCost: body.currencyCost,
      rarity: body.rarity,
      usesType: body.usesType,
      usesCount: body.usesCount,
      potency: body.potency,
    };

    const now = new Date().toISOString();
    const supabase = await createClient();
    const id = crypto.randomUUID();
    const row = {
      id,
      user_id: user.uid,
      data,
      name,
      created_at: now,
      updated_at: now,
    };

    const { error: insertErr } = await supabase.from('user_enhanced_items').insert(row);
    if (insertErr) {
      return apiErrorResponse(
        'Failed to create enhanced item',
        500,
        'POST /api/user/enhanced-items (insert)',
        insertErr,
      );
    }

    return NextResponse.json({ id });
  } catch (err) {
    return apiErrorResponse(
      'Failed to create enhanced item',
      500,
      'POST /api/user/enhanced-items',
      err,
    );
  }
}
