/**
 * Training Point helpers for guided Loadout (L1 + L2) and powers/techniques budgets.
 */

import type { CodexEquipmentItem } from '@/types/codex';
import type { LibraryItem } from '@/types/library';
import type { PathItemRecommendation } from '@/types/archetype';
import type { AbilityName } from '@/types';
import {
  calculateItemCosts,
  type ItemPropertyPayload,
  type ItemPropertyTpRow,
} from '@/lib/calculators/item-calc';
import { getTrainingPointLimit } from '@/lib/proficiencies';
import { getArchetypeAbilityScore } from '@/lib/game/calculations';
import type { CoreRulesMap } from '@/types/core-rules';
import type { ArchetypeCategory } from '@/types';
import { findByNormalizedId } from '@/lib/utils';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';

const loadoutStepCopy = GUIDED_CREATOR_COPY.steps.loadout;

function coercePropertyId(raw: unknown): number | undefined {
  if (typeof raw === 'number' && !Number.isNaN(raw)) return raw;
  if (typeof raw === 'string') {
    const n = parseInt(raw, 10);
    return Number.isNaN(n) ? undefined : n;
  }
  return undefined;
}

function normalizeProperties(
  raw: unknown,
  itemProperties: ItemPropertyTpRow[],
): ItemPropertyPayload[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    if (typeof entry === 'string') {
      const db = itemProperties.find((p) => p.name?.toLowerCase() === entry.toLowerCase());
      const id = db?.id != null ? coercePropertyId(db.id) : undefined;
      return id != null ? { id, name: entry, op_1_lvl: 0 } : { name: entry, op_1_lvl: 0 };
    }
    if (entry && typeof entry === 'object') {
      const obj = entry as ItemPropertyPayload;
      return {
        id: coercePropertyId(obj.id),
        name: obj.name,
        op_1_lvl: obj.op_1_lvl ?? 0,
      };
    }
    return { name: String(entry), op_1_lvl: 0 };
  });
}

export function resolveItemTrainingPoints(
  itemId: string,
  officialItems: LibraryItem[],
  codexEquipment: CodexEquipmentItem[],
  itemProperties: ItemPropertyTpRow[],
): number | null {
  const row =
    findByNormalizedId(officialItems, itemId) ?? findByNormalizedId(codexEquipment, itemId);
  if (!row) return null;
  const props = normalizeProperties('properties' in row ? row.properties : [], itemProperties);
  return Math.round(calculateItemCosts(props, itemProperties).totalTP);
}

function computeSelectedLoadoutTp(
  selections: PathItemRecommendation[],
  officialItems: LibraryItem[],
  codexEquipment: CodexEquipmentItem[],
  itemProperties: ItemPropertyTpRow[],
): number {
  return selections.reduce((sum, ref) => {
    const tp = resolveItemTrainingPoints(ref.id, officialItems, codexEquipment, itemProperties);
    return sum + (tp ?? 0) * Math.max(1, ref.quantity);
  }, 0);
}

function flattenGuidedDraftSelections(draft: {
  armaments: PathItemRecommendation[];
  equipment: PathItemRecommendation[];
}): PathItemRecommendation[] {
  return [...draft.armaments, ...draft.equipment];
}

export function computeGuidedLoadoutTpSummary(
  draft: {
    armaments: PathItemRecommendation[];
    equipment: PathItemRecommendation[];
    abilities: Record<AbilityName, number>;
    mart_abil: AbilityName | null;
    pow_abil: AbilityName | null;
    archetypeType?: ArchetypeCategory | null;
  },
  officialItems: LibraryItem[],
  codexEquipment: CodexEquipmentItem[],
  itemProperties: ItemPropertyTpRow[],
  rules?: Partial<CoreRulesMap>,
): { spent: number; limit: number; remaining: number } {
  const selections = flattenGuidedDraftSelections(draft);
  const spent = computeSelectedLoadoutTp(selections, officialItems, codexEquipment, itemProperties);

  const archetypeAbility = getArchetypeAbilityScore({
    abilities: draft.abilities,
    pow_abil: draft.pow_abil ?? undefined,
    mart_abil: draft.mart_abil ?? undefined,
    archetype: draft.archetypeType ? { id: 'guided-draft', type: draft.archetypeType } : undefined,
  });
  const limit = getTrainingPointLimit(1, archetypeAbility, rules);
  return { spent, limit, remaining: limit - spent };
}

/** Build admin/codex TP resolver from library rows. */
export function createItemTpResolver(
  officialItems: LibraryItem[],
  codexEquipment: CodexEquipmentItem[],
  itemProperties: ItemPropertyTpRow[],
): (itemId: string) => number | null {
  return (itemId) =>
    resolveItemTrainingPoints(itemId, officialItems, codexEquipment, itemProperties);
}

export function trainingPointLimitFromRecommendedAbilities(
  recommended: Record<string, number> | undefined,
  rules?: Partial<CoreRulesMap>,
): number {
  if (!recommended || Object.keys(recommended).length === 0) {
    return getTrainingPointLimit(1, 2, rules);
  }
  const highest = Math.max(...Object.values(recommended).map((v) => Number(v) || 0), 0);
  return getTrainingPointLimit(1, highest, rules);
}

/** Training Points spent above the level-1 pool (warn-only in guided Loadout). */
export function guidedTrainingPointsOverspendAmount(spent: number, limit: number): number {
  const spentN = Math.max(0, Math.floor(Number(spent)) || 0);
  const limitN = Math.max(0, Math.floor(Number(limit)) || 0);
  return Math.max(0, spentN - limitN);
}

export function guidedLoadoutTrainingPointsOverspendMessage(
  spent: number,
  limit: number,
): string | null {
  const over = guidedTrainingPointsOverspendAmount(spent, limit);
  if (over === 0) return null;
  return loadoutStepCopy.trainingPointsOverspent(over);
}

/** Guided Training Points counter — never cap spent at the pool for display or warnings. */
export function guidedTrainingPointsPointStatusInputs(
  spent: number,
  limit: number,
): { total: number; spent: number; remaining: number } {
  const total = Math.max(0, Math.floor(Number(limit)) || 0);
  const spentN = Math.max(0, Math.floor(Number(spent)) || 0);
  return { total, spent: spentN, remaining: total - spentN };
}
