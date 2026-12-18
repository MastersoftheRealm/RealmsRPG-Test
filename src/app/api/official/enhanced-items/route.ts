import { NextRequest, NextResponse } from 'next/server';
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
  completeRuleRow,
  fetchRulesReleaseAdminRows,
  findAdminRow,
  isMetadataOnlyPatch,
  stageRuleTableWrite,
} from '@/lib/rules-release';
import { mapRulesReleaseError } from '@/lib/rules-release-error';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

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

function revalidateAdminEnhancedPaths(): void {
  revalidatePath('/admin/public-library');
  revalidatePath('/admin/releases');
}

function enhancedStageError(err: unknown, fallback: string): NextResponse {
  const message = err instanceof Error ? err.message : fallback;
  return NextResponse.json({ error: mapRulesReleaseError({ message }, fallback) }, { status: 409 });
}

export async function GET() {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return NextResponse.json(auth.body, { status: auth.status });
    }

    const { rows } = await fetchRulesReleaseAdminRows(auth.userId, 'official_enhanced_items');
    const items = rows
      .slice()
      .sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))
      .map((record) => ({
        ...record,
        rulesVersion: resolveRulesVersion(record.rules_version),
      }));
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
    const id = crypto.randomUUID();
    const snapshot = completeRuleRow('official_enhanced_items', {
      id,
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

    try {
      await stageRuleTableWrite({
        actorId: auth.userId,
        table: 'official_enhanced_items',
        rowKey: id,
        op: 'insert',
        patch: snapshot,
      });
      revalidateAdminEnhancedPaths();
      return NextResponse.json({ ok: true, id });
    } catch (err) {
      return enhancedStageError(err, 'Failed to create enhanced item');
    }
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

    const current = await findAdminRow(auth.userId, 'official_enhanced_items', id);
    if (!current) {
      return NextResponse.json({ error: 'Enhanced item not found' }, { status: 404 });
    }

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

    if (isMetadataOnlyPatch(updates)) {
      const supabase = createServiceRoleClient();
      const { error } = await supabase
        .from('official_enhanced_items')
        .update({
          catalog_listing: String(updates.catalog_listing),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (error) {
        return NextResponse.json(
          { error: mapRulesReleaseError(error, 'Failed to update listing') },
          { status: 409 },
        );
      }
      revalidateAdminEnhancedPaths();
      return NextResponse.json({ ok: true });
    }

    try {
      await stageRuleTableWrite({
        actorId: auth.userId,
        table: 'official_enhanced_items',
        rowKey: id,
        op: 'update',
        patch: updates,
        expectedRevision: body.expectedRevision ?? null,
        expectedRevisionProvided: body.expectedRevision !== undefined,
      });
      revalidateAdminEnhancedPaths();
      return NextResponse.json({ ok: true });
    } catch (err) {
      return enhancedStageError(err, 'Failed to update enhanced item');
    }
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

    const current = await findAdminRow(auth.userId, 'official_enhanced_items', id);
    if (!current) {
      return NextResponse.json({ error: 'Enhanced item not found' }, { status: 404 });
    }

    try {
      await stageRuleTableWrite({
        actorId: auth.userId,
        table: 'official_enhanced_items',
        rowKey: id,
        op: 'delete',
        patch: null,
      });
      revalidateAdminEnhancedPaths();
      return NextResponse.json({ ok: true });
    } catch (err) {
      return enhancedStageError(err, 'Failed to delete enhanced item');
    }
  } catch (err) {
    return apiErrorResponse(
      'Failed to delete enhanced item',
      500,
      'DELETE /api/official/enhanced-items',
      err,
    );
  }
}
