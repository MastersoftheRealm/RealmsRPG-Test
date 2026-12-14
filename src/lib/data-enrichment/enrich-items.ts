import type { UserItem } from '@/hooks/use-user-library';
import {
  resolveWeaponRangeDisplay,
  resolveShieldBlockDisplay,
  resolveShieldDamageDisplay,
  type ItemPropertyPayload,
} from '@/lib/calculators';
import { resolveArmorDamageReduction } from '@/lib/game/resolve-armor-damage-reduction';
import type { CodexEquipmentItem, EnrichedItem } from './types';
import { deriveAbilityRequirementFromProperties } from '@/lib/game/weapon-attack-ability';
import { findByIdOrName } from '@/lib/utils';
import { enrichedRefId } from './enriched-id';
import { equipmentCurrency } from '@/lib/codex/equipment-list';

function savedInventoryUnitCost(charItem: unknown): number | undefined {
  if (!charItem || typeof charItem !== 'object') return undefined;
  const cost = (charItem as { cost?: unknown }).cost;
  if (cost == null) return undefined;
  if (typeof cost === 'number' && Number.isFinite(cost)) return cost;
  return undefined;
}

function catalogUnitCostForFill(source: {
  currency?: number | undefined;
  gold_cost?: number | undefined;
}): number | undefined {
  const value = equipmentCurrency(source);
  return Number.isFinite(value) ? value : undefined;
}

function withResolvedCost<T extends Record<string, unknown>>(
  row: T,
  charItem: unknown,
  catalogSource?: { currency?: number | undefined; gold_cost?: number | undefined },
): T & { cost?: number } {
  const saved = savedInventoryUnitCost(charItem);
  if (saved !== undefined) return { ...row, cost: saved };
  if (catalogSource) {
    const filled = catalogUnitCostForFill(catalogSource);
    if (filled !== undefined) return { ...row, cost: filled };
  }
  return row;
}

/**
 * Enrich character equipment with full data from the user and public item libraries.
 * Id wins across both libraries; a name-only tie keeps the user row.
 * Falls back to Codex equipment data for general items if not found in either library.
 */
export function enrichItems(
  characterItems:
    | Array<{
        id?: string | number | undefined;
        name?: string | undefined;
        description?: string | undefined;
        equipped?: boolean | undefined;
        type?: string | undefined;
        quantity?: number | undefined;
        cost?: number | undefined;
      }>
    | undefined,
  userItemLibrary: UserItem[],
  itemType: 'weapon' | 'armor' | 'equipment' | 'shield',
  codexEquipment?: CodexEquipmentItem[],
  publicItemLibrary?: UserItem[],
): EnrichedItem[] {
  if (!characterItems || characterItems.length === 0) return [];

  return characterItems.map((charItem) => {
    const name =
      typeof charItem === 'string' ? charItem : charItem.name || String(charItem.id || '');
    const equipped = typeof charItem === 'object' ? !!charItem.equipped : false;
    // Nullish only: an explicit 0 stays 0. A missing quantity is the default 1.
    const quantity = typeof charItem === 'object' ? (charItem.quantity ?? 1) : 1;

    const libraryItem = findByIdOrName(
      [...userItemLibrary, ...(publicItemLibrary ?? [])],
      charItem,
    );

    if (libraryItem) {
      // Convert properties from SavedProperty objects to string names
      const props = (libraryItem.properties || []) as Array<{
        id?: number | undefined;
        name?: string | undefined;
        op_1_lvl?: number | undefined;
      }>;
      const propertyNames = props
        .map((p) => (typeof p === 'string' ? p : p.name))
        .filter((name): name is string => typeof name === 'string');
      // Use saved abilityRequirement, or derive from properties (e.g. old items that only stored requirement as property)
      const abilityRequirement =
        libraryItem.abilityRequirement ?? deriveAbilityRequirementFromProperties(props);
      // Shield-specific: saved dice + property ladder (display only)
      const shieldAmount =
        itemType === 'shield'
          ? resolveShieldBlockDisplay({
              shieldDR: libraryItem.shieldDR,
              properties: props as ItemPropertyPayload[],
            })
          : undefined;
      const shieldDamage =
        itemType === 'shield'
          ? resolveShieldDamageDisplay({
              shieldDamage: libraryItem.shieldDamage,
              hasShieldDamage: libraryItem.hasShieldDamage,
              properties: props as ItemPropertyPayload[],
              damage: libraryItem.damage,
            })
          : undefined;
      const armorValue =
        itemType === 'armor'
          ? resolveArmorDamageReduction({ ...libraryItem, properties: props })
          : undefined;
      return withResolvedCost(
        {
          id: enrichedRefId(charItem, libraryItem.id),
          name: libraryItem.name,
          description: libraryItem.description ?? '',
          type: libraryItem.type || itemType,
          equipped,
          quantity,
          damage: libraryItem.damage,
          armorValue,
          properties: propertyNames,
          range:
            itemType === 'weapon' || itemType === 'shield'
              ? resolveWeaponRangeDisplay(undefined, props)
              : undefined,
          // Armor-specific fields
          critRange: libraryItem.criticalRangeIncrease,
          agilityReduction: libraryItem.agilityReduction,
          abilityRequirement,
          shieldAmount,
          shieldDamage,
          libraryItem,
        },
        charItem,
        itemType === 'equipment'
          ? {
              currency: (libraryItem as { currency?: number }).currency,
              gold_cost: (libraryItem as { gold_cost?: number }).gold_cost,
            }
          : undefined,
      );
    }

    // For equipment, also check Codex as fallback (by ID first, then name)
    if (codexEquipment && codexEquipment.length > 0) {
      const searchName = (name || '').toLowerCase();
      const charId = typeof charItem === 'object' ? String(charItem.id || '') : '';
      const codexItem = codexEquipment.find(
        (item) =>
          (charId && item.id === charId) ||
          String(item.name ?? '').toLowerCase() === searchName ||
          item.id === name,
      );

      if (codexItem) {
        return withResolvedCost(
          {
            id: enrichedRefId(charItem, codexItem.id),
            name: codexItem.name,
            description: codexItem.description || '',
            type: codexItem.type || itemType,
            equipped,
            quantity,
            damage: codexItem.damage,
            armorValue: resolveArmorDamageReduction({
              armor_value: codexItem.armor_value,
              properties: (codexItem.properties ?? []).map((name) => ({ name })),
            }),
            properties: codexItem.properties || [],
          },
          charItem,
          codexItem,
        );
      }
    }

    // Not found in library or Codex — keep character-stored fields (custom inventory items).
    const itemId = typeof charItem === 'object' ? String(charItem.id || name) : name;
    const storedDescription =
      typeof charItem === 'object' && typeof charItem.description === 'string'
        ? charItem.description.trim()
        : '';
    const storedType =
      typeof charItem === 'object' ? String(charItem.type || '').toLowerCase() : '';
    const resolvedType: EnrichedItem['type'] =
      storedType === 'weapon' ||
      storedType === 'armor' ||
      storedType === 'shield' ||
      storedType === 'equipment'
        ? storedType
        : itemType;
    return withResolvedCost(
      {
        id: itemId,
        name: name || itemId,
        description: storedDescription || 'Item not found in your library',
        type: resolvedType,
        equipped,
        quantity,
        notInLibrary: true,
      },
      charItem,
    );
  });
}
