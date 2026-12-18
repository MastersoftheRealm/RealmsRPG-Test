import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireAdminSession, requireLiveAdminSession } from '@/lib/admin';
import { getGameRulesFallback } from '@/hooks/use-game-rules';
import { apiErrorResponse } from '@/lib/api-error';
import {
  officialEnhancedItemCreateSchema,
  officialEnhancedItemPatchSchema,
  uuidQuerySchema,
  validateJson,
  validateQuery,
  verifyMutationRequest,
} from '@/lib/api-validation';
import {
  getEnhancedCraftingRequirements,
  getEnhancedMarketPrice,
  getMultipleUseAdjustedEnergy,
} from '@/rules/crafting-utils';
import { resolveRulesVersion, stripClientRulesVersion } from '@/rules/rules-version';
import {
  isRulesPublishGuardError,
  RULES_PUBLISH_GUARD_MESSAGE,
} from '@/lib/rules-publish-guard-error';

/** Market price and rarity are derived from the power's energy after the uses adjustment. */
function computeEnhancedPricing(
  powerEnergy: number,
  usesType: 'full' | 'partial' | 'permanent',
  usesCount?: number,
): { currencyCost: number; rarity: string } | null {
  const rules = getGameRulesFallback().CRAFTING;
  const idx = getMultipleUseIndex(rules, usesType, usesCount);
  const effectiveEnergy =
    idx >= 0 ? getMultipleUseAdjustedEnergy(powerEnergy, idx, rules) : powerEnergy;
  const enhancedReq = getEnhancedCraftingRequirements(effectiveEnergy, rules);
  if (!enhancedReq) return null;
  return {
    currencyCost: getEnhancedMarketPrice(enhancedReq.materialCost, rules),
    rarity: enhancedReq.rarity,
  };
}

function getMultipleUseIndex(
  rules: ReturnType<typeof getGameRulesFallback>['CRAFTING'],
  usesType: 'full' | 'partial' | 'permanent',
  usesCount?: number,
): number {
  const table = rules.multipleUseTable ?? [];

  if (usesType === 'permanent') {
    return table.findIndex(
      (row) => row.partialRecovery === 'permanent' && row.fullRecovery === 'permanent',
    );
  }

  if (!usesCount) return -1;

  if (usesType === 'full') {
    return table.findIndex(
      (row) => typeof row.fullRecovery === 'number' && row.fullRecovery === usesCount,
    );
  }

  return table.findIndex(
    (row) => typeof row.partialRecovery === 'number' && row.partialRecovery === usesCount,
  );
}

export async function GET() {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return NextResponse.json(auth.body, { status: auth.status });
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('official_enhanced_items')
      .select(
        'id, name, description, currency_cost, rarity, base_item_source, base_item_id, base_item_name, base_item_description, power_source, power_id, power_name, uses_type, uses_count, catalog_listing, payload, created_at, updated_at, rules_version',
      )
      .order('updated_at', { ascending: false });

    if (error) {
      return apiErrorResponse(
        'Failed to load official enhanced items',
        500,
        'GET /api/official/enhanced-items',
        error,
      );
    }

    const items = (data ?? []).map((row) => {
      const record = row as Record<string, unknown>;
      return {
        ...record,
        rulesVersion: resolveRulesVersion(record.rules_version),
      };
    });
    return NextResponse.json(items);
  } catch (err) {
    return apiErrorResponse(
      'Failed to load official enhanced items',
      500,
      'GET /api/official/enhanced-items',
      err,
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireLiveAdminSession();
    if (!auth.ok) {
      return NextResponse.json(auth.body, { status: auth.status });
    }

    const validation = await validateJson(req, officialEnhancedItemCreateSchema);
    if (!validation.success) return validation.error;
    const parsed = validation.data;

    const pricing = computeEnhancedPricing(parsed.powerEnergy, parsed.usesType, parsed.usesCount);
    if (!pricing) {
      return NextResponse.json(
        { error: 'No enhanced crafting row found for this energy' },
        { status: 400 },
      );
    }
    const { currencyCost, rarity } = pricing;

    const supabase = await createClient();
    const { error } = await supabase.from('official_enhanced_items').insert({
      name: parsed.name,
      description: parsed.description ?? null,
      currency_cost: currencyCost,
      rarity,
      base_item_source: parsed.baseItemSource,
      base_item_id: parsed.baseItemId ?? null,
      base_item_name: parsed.baseItemName,
      base_item_description: parsed.baseItemDescription ?? null,
      power_source: parsed.powerSource,
      power_id: parsed.powerId,
      power_name: parsed.powerName,
      uses_type: parsed.usesType,
      uses_count: parsed.usesType === 'permanent' ? null : (parsed.usesCount ?? 1),
      catalog_listing: parsed.catalogListing ?? 'listed',
      payload: stripClientRulesVersion((parsed.payload ?? {}) as Record<string, unknown>),
    });

    if (error) {
      if (isRulesPublishGuardError(error)) {
        return NextResponse.json({ error: RULES_PUBLISH_GUARD_MESSAGE }, { status: 409 });
      }
      return apiErrorResponse(
        'Failed to create enhanced item',
        500,
        'POST /api/official/enhanced-items (insert)',
        error,
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(
      'Failed to create enhanced item',
      500,
      'POST /api/official/enhanced-items',
      err,
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireLiveAdminSession();
    if (!auth.ok) {
      return NextResponse.json(auth.body, { status: auth.status });
    }

    const queryResult = validateQuery(req, uuidQuerySchema);
    if (!queryResult.success) return queryResult.error;
    const { id } = queryResult.data;

    const validation = await validateJson(req, officialEnhancedItemPatchSchema);
    if (!validation.success) return validation.error;
    const body = validation.data;

    const supabase = await createClient();
    const { data: current, error: loadError } = await supabase
      .from('official_enhanced_items')
      .select('uses_type, uses_count')
      .eq('id', id)
      .maybeSingle();
    if (loadError) {
      return apiErrorResponse(
        'Failed to update enhanced item',
        500,
        'PATCH /api/official/enhanced-items (load)',
        loadError,
      );
    }
    if (!current) {
      return NextResponse.json({ error: 'Enhanced item not found' }, { status: 404 });
    }

    // Build the update from only the validated, provided fields.
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.description !== undefined) updates.description = body.description;
    if (body.baseItemSource !== undefined) updates.base_item_source = body.baseItemSource;
    if (body.baseItemId !== undefined) updates.base_item_id = body.baseItemId;
    if (body.baseItemName !== undefined) updates.base_item_name = body.baseItemName;
    if (body.baseItemDescription !== undefined) {
      updates.base_item_description = body.baseItemDescription;
    }
    if (body.powerSource !== undefined) updates.power_source = body.powerSource;
    if (body.powerId !== undefined) updates.power_id = body.powerId;
    if (body.powerName !== undefined) updates.power_name = body.powerName;
    if (body.usesType !== undefined) {
      updates.uses_type = body.usesType;
      updates.uses_count = body.usesType === 'permanent' ? null : (body.usesCount ?? null);
    } else if (body.usesCount !== undefined) {
      updates.uses_count = body.usesCount;
    }
    if (body.payload !== undefined) {
      updates.payload = stripClientRulesVersion(body.payload as Record<string, unknown>);
    }
    if (body.catalogListing !== undefined) updates.catalog_listing = body.catalogListing;

    // Cost and rarity are derived, so they have to be recomputed whenever the power or its
    // uses change; leaving the stored values would price the item off its previous power.
    if (body.powerEnergy !== undefined) {
      const usesType = body.usesType ?? (current.uses_type as 'full' | 'partial' | 'permanent');
      const usesCount =
        body.usesType !== undefined
          ? (body.usesCount ?? undefined)
          : ((current.uses_count as number | null) ?? undefined);
      const pricing = computeEnhancedPricing(body.powerEnergy, usesType, usesCount);
      if (!pricing) {
        return NextResponse.json(
          { error: 'No enhanced crafting row found for this energy' },
          { status: 400 },
        );
      }
      updates.currency_cost = pricing.currencyCost;
      updates.rarity = pricing.rarity;
    }

    const { error } = await supabase.from('official_enhanced_items').update(updates).eq('id', id);

    if (error) {
      if (isRulesPublishGuardError(error)) {
        return NextResponse.json({ error: RULES_PUBLISH_GUARD_MESSAGE }, { status: 409 });
      }
      return apiErrorResponse(
        'Failed to update enhanced item',
        500,
        'PATCH /api/official/enhanced-items (update)',
        error,
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(
      'Failed to update enhanced item',
      500,
      'PATCH /api/official/enhanced-items',
      err,
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireLiveAdminSession();
    if (!auth.ok) {
      return NextResponse.json(auth.body, { status: auth.status });
    }

    const denied = verifyMutationRequest(req);
    if (denied) return denied;

    const queryResult = validateQuery(req, uuidQuerySchema);
    if (!queryResult.success) return queryResult.error;
    const { id } = queryResult.data;

    const supabase = await createClient();
    const { error } = await supabase.from('official_enhanced_items').delete().eq('id', id);

    if (error) {
      if (isRulesPublishGuardError(error)) {
        return NextResponse.json({ error: RULES_PUBLISH_GUARD_MESSAGE }, { status: 409 });
      }
      return apiErrorResponse(
        'Failed to delete enhanced item',
        500,
        'DELETE /api/official/enhanced-items',
        error,
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(
      'Failed to delete enhanced item',
      500,
      'DELETE /api/official/enhanced-items',
      err,
    );
  }
}
