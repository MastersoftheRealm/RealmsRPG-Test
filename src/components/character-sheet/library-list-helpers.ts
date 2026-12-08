/**
 * Shared enrichment + display helpers for character sheet library lists.
 */

import { getWeaponAttackBonusFromProperties } from '@/lib/game/weapon-attack-ability';
import {
  deriveCriticalRangeIncreaseFromProperties,
  type ItemPropertyPayload,
} from '@/lib/calculators';
import { resolveArmorDamageReduction } from '@/lib/game/resolve-armor-damage-reduction';
import { calculateCriticalRange } from '@/lib/game/calculations';
import type { CoreRulesMap } from '@/types/core-rules';
import {
  characterPartsToPartData,
  itemPropertiesToPartData,
  type CodexPartRow,
  type CodexPropertyRow,
} from '@/lib/library/part-display';
import {
  formatArmorCriticalRangeListValue,
  TP_COST_LABEL,
} from '@/lib/detail-option/compact-facts';
import { capitalizeWords } from '@/lib/utils';
import type { PartData } from '@/components/patterns';
import type { ColumnValue } from '@/components/patterns/list/grid-list-row-types';
import type { EntityArmorRow } from '@/components/patterns/list/entity-library-sections-types';
import type { Abilities, CharacterPower, CharacterTechnique, Item } from '@/types';

export type CodexPart = CodexPartRow;
export type CodexProperty = CodexPropertyRow;

export type ItemWithLibrarySource = Item & {
  libraryItem?:
    | {
        properties?: Array<ArmorPropertyPayload> | Item['properties'] | undefined;
        damageReduction?: number | undefined;
        armorValue?: number | undefined;
        armor?: number | undefined;
        armor_value?: number | undefined;
        criticalRangeIncrease?: number | undefined;
        critRange?: number | undefined;
      }
    | undefined;
};

export function partsToPartData(
  parts?: CharacterPower['parts'] | CharacterTechnique['parts'],
  codexParts: CodexPart[] = [],
  variant: 'power' | 'technique' = 'power',
): PartData[] {
  return characterPartsToPartData(parts, codexParts, variant);
}

export const propertiesToPartData = itemPropertiesToPartData;

function chipDescriptionWithOptionLevels(
  baseDescription: string | undefined,
  optionLevels: PartData['optionLevels'],
): string | undefined {
  const parts: string[] = [];
  if (baseDescription?.trim()) parts.push(baseDescription.trim());
  if (optionLevels) {
    const opts: string[] = [];
    if ((optionLevels.opt1 ?? 0) > 0) opts.push(`Option 1: Lv.${optionLevels.opt1}`);
    if ((optionLevels.opt2 ?? 0) > 0) opts.push(`Option 2: Lv.${optionLevels.opt2}`);
    if ((optionLevels.opt3 ?? 0) > 0) opts.push(`Option 3: Lv.${optionLevels.opt3}`);
    if (opts.length > 0) parts.push(opts.join('; '));
  }
  return parts.length > 0 ? parts.join('\n\n') : undefined;
}

export function formatArea(area: string | undefined): string {
  if (!area) return '-';
  const lower = area.toLowerCase().trim();
  if (lower === '1 target' || lower === 'single target' || lower === 'target') return 'Target';
  return capitalizeWords(area);
}

export function formatDamageType(damage: string | undefined): string {
  if (!damage) return '-';
  return capitalizeWords(damage);
}

export function resolveItemProperties(
  item: ItemWithLibrarySource | ArmorCombatStatInput,
): Item['properties'] | undefined {
  const fromLib = item.libraryItem?.properties;
  if (fromLib && fromLib.length > 0) return fromLib as Item['properties'];
  return item.properties as Item['properties'] | undefined;
}

type ArmorPropertyPayload =
  | string
  | { id?: number | undefined; name?: string | undefined; op_1_lvl?: number | undefined };

function armorPropertiesToPayload(
  props: Array<ArmorPropertyPayload> | Item['properties'] | undefined,
): ItemPropertyPayload[] {
  const payloads: ItemPropertyPayload[] = [];
  for (const prop of props ?? []) {
    if (!prop) continue;
    if (typeof prop === 'string') {
      payloads.push({ name: prop });
      continue;
    }
  const named = prop as {
      id?: number | undefined;
      name?: string | undefined;
      op_1_lvl?: number | undefined;
    };
    payloads.push({
      id: typeof named.id === 'number' ? named.id : undefined,
      name: named.name,
      op_1_lvl: named.op_1_lvl,
    });
  }
  return payloads;
}

function firstStoredArmorScalar(
  ...candidates: Array<number | null | undefined>
): number | undefined {
  for (const value of candidates) {
    if (typeof value === 'number' && !Number.isNaN(value)) return value;
  }
  return undefined;
}

interface ArmorItemCombatStats {
  damageReduction: number;
  criticalRangeIncrease: number;
}

type ArmorCombatStatInput = {
  damageReduction?: number | undefined;
  armorValue?: number | undefined;
  armor?: number | undefined;
  armor_value?: number | undefined;
  criticalRangeIncrease?: number | undefined;
  critRange?: number | undefined;
  properties?: Array<ArmorPropertyPayload> | Item['properties'] | undefined;
  libraryItem?: ItemWithLibrarySource['libraryItem'];
};

/** Damage Reduction and Critical Range +1 bonus for one armor item (matches library armor rows). */
export function deriveArmorItemCombatStats(item: ArmorCombatStatInput): ArmorItemCombatStats {
  const fromLib = item.libraryItem;
  const props = resolveItemProperties(item);
  const payload = armorPropertiesToPayload(props);
  const stored = firstStoredArmorScalar(
    item.damageReduction,
    item.armorValue,
    item.armor,
    item.armor_value,
    fromLib?.damageReduction,
    fromLib?.armorValue,
    fromLib?.armor,
    fromLib?.armor_value,
  );
  const damageReduction = resolveArmorDamageReduction({
    ...(stored !== undefined ? { damageReduction: stored } : {}),
    properties: payload,
  });
  let criticalRangeIncrease =
    item.criticalRangeIncrease ??
    item.critRange ??
    fromLib?.criticalRangeIncrease ??
    fromLib?.critRange ??
    0;
  if (criticalRangeIncrease === 0) {
    criticalRangeIncrease = deriveCriticalRangeIncreaseFromProperties(payload);
  }

  return { damageReduction, criticalRangeIncrease };
}

/** Creature stat block / play armor list — DR and Crit + columns (matches library browse). */
export function buildPlayArmorRowColumns(
  row: Pick<EntityArmorRow, 'damageReduction' | 'armorValue' | 'properties' | 'columns'>,
): ColumnValue[] {
  if (row.columns && row.columns.length > 0) {
    return row.columns;
  }
  const stats = deriveArmorItemCombatStats({
    damageReduction: row.damageReduction,
    armorValue: row.armorValue,
    properties: row.properties as Item['properties'] | undefined,
  });
  const dr = stats.damageReduction > 0 ? String(stats.damageReduction) : '-';
  const crit = formatArmorCriticalRangeListValue(stats.criticalRangeIncrease);
  return [
    { key: 'dr', value: dr, align: 'center' },
    { key: 'crit', value: crit, align: 'center' },
  ];
}

interface EquippedArmorQuickRef {
  damageReduction: number;
  /** Stacked Critical Range +1 from equipped armor (0 when armor does not modify crit). */
  criticalRangeIncrease: number;
  /** Evasion + over-target + increase. Only show in the header when increase > 0. */
  criticalRange: number;
}

/** Aggregated DR and effective Critical Range threshold for equipped armor (null if none equipped). */
export function getEquippedArmorQuickRef(
  armor: Item[] | undefined,
  evasion: number,
  rules?: Partial<CoreRulesMap>,
): EquippedArmorQuickRef | null {
  const equipped = (armor ?? []).filter((a) => a?.equipped);
  if (equipped.length === 0) return null;

  let damageReduction = 0;
  let criticalRangeIncrease = 0;
  for (const piece of equipped) {
    const stats = deriveArmorItemCombatStats(piece as ItemWithLibrarySource);
    damageReduction += stats.damageReduction;
    criticalRangeIncrease += stats.criticalRangeIncrease;
  }

  return {
    damageReduction,
    criticalRangeIncrease,
    criticalRange: calculateCriticalRange(evasion, criticalRangeIncrease, rules),
  };
}

export function getWeaponAttackBonus(
  weapon: Item,
  abilities?: Abilities,
  martialProficiency?: number,
): { bonus: number; abilityName: string } {
  const props = resolveItemProperties(weapon) ?? weapon.properties ?? [];
  const { bonus, abilityName } = getWeaponAttackBonusFromProperties(
    props as {
      id?: number | undefined;
      name?: string | undefined;
      op_1_lvl?: number | undefined;
    }[],
    abilities,
    martialProficiency,
  );
  return { bonus, abilityName };
}

/**
 * Character sheet / play-list part & property chips.
 * Always expandable (description / TP / options) — not guided-creator descriptor + InfoTippy.
 * Cost label is dense `TP` (`TP: N` in ExpandableChip), not spelled-out Training Points.
 */
export function partDataToChips(parts: PartData[]) {
  return parts.map((p) => {
    const hasCost = (p.tpCost ?? 0) > 0;
    return {
      name: p.name,
      description: chipDescriptionWithOptionLevels(p.description, p.optionLevels),
      cost: p.tpCost,
      costLabel: TP_COST_LABEL,
      category: hasCost ? ('cost' as const) : ('default' as const),
      level: p.optionLevels
        ? Math.max(p.optionLevels.opt1 ?? 0, p.optionLevels.opt2 ?? 0, p.optionLevels.opt3 ?? 0) ||
          undefined
        : undefined,
      options: p.options,
      kind: 'expandable' as const,
    };
  });
}
