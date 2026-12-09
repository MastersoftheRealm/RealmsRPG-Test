/**
 * Pure bootstrap helpers for power creator — cache restore and library load.
 * Used at workspace mount (remount key) so hydrate logic stays out of useEffect.
 */

import type { PowerPart } from '@/hooks';
import {
  normalizePowerComposition,
  type AreaConfig,
  type DurationConfig,
  type PowerComposition,
} from '@/lib/calculators';
import { derivePowerAttackMode, normalizeAttackMode, type AttackMode } from '@/lib/attack-mode';
import { readNewCreatorDraftCache } from '@/lib/game/creator-cache';
import { normalizeTargetedDefenses } from '@/lib/game/targeted-defenses';
import { CREATOR_CACHE_KEYS } from '@/lib/game/creator-constants';
import {
  POWER_ADVANCED_MECHANIC_CATEGORIES,
  POWER_AUTO_MECHANIC_PART_NAMES,
} from '@/lib/calculators/power-mechanic-constants';
import type { AdvancedPart, DamageConfig, RangeConfig, SelectedPart } from './power-creator-types';

export type PowerLibraryRecord = {
  name?: string | undefined;
  description?: string | undefined;
  parts?: unknown | undefined;
  powerParts?: unknown | undefined;
  damage?: unknown | undefined;
  actionType?: string | undefined;
  isReaction?: boolean | undefined;
  attackMode?: unknown | undefined;
  weapon?: { id?: string | number | undefined; name?: string | undefined };
  range?: { steps?: number | undefined };
  area?: {
    type?: string | undefined;
    level?: number | undefined;
    applyDuration?: boolean | undefined;
  };
  duration?: {
    type?: string | undefined;
    value?: number | undefined;
    applyDuration?: boolean | undefined;
    focus?: boolean | undefined;
    noHarm?: boolean | undefined;
    endsOnActivation?: boolean | undefined;
    sustain?: number | undefined;
  };
  imageId?: string | null | undefined;
  image_id?: string | null | undefined;
  imageUrl?: string | null | undefined;
  image_url?: string | null | undefined;
  targetedDefenses?: string[] | undefined;
  composition?: unknown;
};

export interface PowerCreatorCache {
  name: string;
  description: string;
  selectedParts: Array<{
    partId: string | number;
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
    applyDuration: boolean;
    selectedCategory: string;
  }>;
  selectedAdvancedParts: Array<{
    partId: string | number;
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
    applyDuration: boolean;
  }>;
  actionType: string;
  isReaction: boolean;
  damage: DamageConfig | DamageConfig[];
  range: RangeConfig;
  area: AreaConfig;
  duration: DurationConfig;
  attackMode: AttackMode;
  imageId?: string | null | undefined;
  imageUrl?: string | null | undefined;
  targetedDefenses?: string[] | undefined;
  /** Built-in variants draft (ADR-0029); top-level fields are the shared / first variant. */
  composition?: PowerComposition | undefined;
  timestamp: number;
}

export interface PowerCreatorFormState {
  name: string;
  description: string;
  selectedParts: SelectedPart[];
  selectedAdvancedParts: AdvancedPart[];
  actionType: string;
  isReaction: boolean;
  damages: DamageConfig[];
  range: RangeConfig;
  area: AreaConfig;
  duration: DurationConfig;
  attackMode: AttackMode;
  imageId: string | null;
  imageUrl: string | null;
  targetedDefenses: string[];
  composition: PowerComposition | null;
}

const DEFAULT_DURATION: DurationConfig = {
  type: 'instant',
  value: 1,
  applyDuration: false,
  focus: false,
  noHarm: false,
  endsOnActivation: false,
  sustain: 0,
};

export function emptyPowerCreatorFormState(): PowerCreatorFormState {
  return {
    name: '',
    description: '',
    selectedParts: [],
    selectedAdvancedParts: [],
    actionType: 'basic',
    isReaction: false,
    damages: [{ amount: 0, size: 6, type: 'none', applyDuration: false }],
    range: { steps: 0 },
    area: { type: 'none', level: 1, applyDuration: false },
    duration: DEFAULT_DURATION,
    attackMode: 'none',
    imageId: null,
    imageUrl: null,
    targetedDefenses: [],
    composition: null,
  };
}

function restorePartsFromCache(
  savedParts: PowerCreatorCache['selectedParts'],
  powerParts: PowerPart[],
): SelectedPart[] {
  const restored: SelectedPart[] = [];
  for (const savedPart of savedParts) {
    const foundPart = powerParts.find((p) => String(p.id) === String(savedPart.partId));
    if (foundPart) {
      restored.push({
        part: foundPart,
        op_1_lvl: savedPart.op_1_lvl,
        op_2_lvl: savedPart.op_2_lvl,
        op_3_lvl: savedPart.op_3_lvl,
        applyDuration: savedPart.applyDuration,
        selectedCategory: savedPart.selectedCategory,
      });
    }
  }
  return restored;
}

function restoreAdvancedFromCache(
  savedParts: PowerCreatorCache['selectedAdvancedParts'],
  powerParts: PowerPart[],
): AdvancedPart[] {
  const restored: AdvancedPart[] = [];
  for (const savedPart of savedParts) {
    const foundPart = powerParts.find((p) => String(p.id) === String(savedPart.partId));
    if (foundPart) {
      restored.push({
        part: foundPart,
        op_1_lvl: savedPart.op_1_lvl,
        op_2_lvl: savedPart.op_2_lvl,
        op_3_lvl: savedPart.op_3_lvl,
        applyDuration: savedPart.applyDuration,
        selectedCategory: foundPart.category || 'any',
      });
    }
  }
  return restored;
}

function restorePowerCreatorFromCache(powerParts: PowerPart[]): PowerCreatorFormState | null {
  const parsed = readNewCreatorDraftCache<PowerCreatorCache>(CREATOR_CACHE_KEYS.POWER);
  if (!parsed) return null;

  const base = emptyPowerCreatorFormState();
  const d = parsed.damage;
  const damages =
    Array.isArray(d) && d.length > 0
      ? d.map((x) => ({ ...x, applyDuration: x.applyDuration ?? false }))
      : d && !Array.isArray(d)
        ? [
            {
              ...d,
              amount: d.amount ?? 0,
              size: d.size ?? 6,
              type: d.type ?? 'none',
              applyDuration: d.applyDuration ?? false,
            },
          ]
        : base.damages;

  return {
    name: parsed.name || '',
    description: parsed.description || '',
    selectedParts: parsed.selectedParts?.length
      ? restorePartsFromCache(parsed.selectedParts, powerParts)
      : [],
    selectedAdvancedParts: parsed.selectedAdvancedParts?.length
      ? restoreAdvancedFromCache(parsed.selectedAdvancedParts, powerParts)
      : [],
    actionType: parsed.actionType || 'basic',
    isReaction: parsed.isReaction || false,
    damages,
    range: parsed.range || base.range,
    area: parsed.area || base.area,
    duration: parsed.duration || base.duration,
    attackMode: normalizeAttackMode(parsed.attackMode) ?? 'none',
    imageId: parsed.imageId ?? null,
    imageUrl: parsed.imageUrl ?? null,
    targetedDefenses: normalizeTargetedDefenses(parsed.targetedDefenses),
    composition: normalizePowerComposition(parsed.composition),
  };
}

export function powerLibraryRecordToFormState(
  power: PowerLibraryRecord,
  powerParts: PowerPart[],
): PowerCreatorFormState {
  const savedParts = (power.parts || power.powerParts || []) as Array<{
    id?: number | string | undefined;
    name?: string | undefined;
    op_1_lvl?: number | undefined;
    op_2_lvl?: number | undefined;
    op_3_lvl?: number | undefined;
    applyDuration?: boolean | undefined;
    isAdvanced?: boolean | undefined;
  }>;

  const loadedParts: SelectedPart[] = [];
  const loadedAdvancedParts: AdvancedPart[] = [];

  for (const savedPart of savedParts) {
    const matchedPart = powerParts.find(
      (p) => p.id === String(savedPart.id) || p.name === savedPart.name,
    );

    if (matchedPart) {
      if (POWER_AUTO_MECHANIC_PART_NAMES.has(matchedPart.name)) continue;

      const partData = {
        part: matchedPart,
        op_1_lvl: savedPart.op_1_lvl || 0,
        op_2_lvl: savedPart.op_2_lvl || 0,
        op_3_lvl: savedPart.op_3_lvl || 0,
        applyDuration: savedPart.applyDuration || false,
      };

      if (
        savedPart.isAdvanced ||
        (matchedPart.mechanic &&
          POWER_ADVANCED_MECHANIC_CATEGORIES.includes(
            matchedPart.category as (typeof POWER_ADVANCED_MECHANIC_CATEGORIES)[number],
          ))
      ) {
        loadedAdvancedParts.push({
          ...partData,
          selectedCategory: matchedPart.category || 'any',
        });
      } else if (!matchedPart.mechanic) {
        loadedParts.push({
          ...partData,
          selectedCategory: matchedPart.category || 'any',
        });
      }
    }
  }

  let damageData: Array<{
    amount?: number | undefined;
    size?: number | undefined;
    type?: string | undefined;
    applyDuration?: boolean | undefined;
  }> = [];
  if (Array.isArray(power.damage)) {
    damageData = power.damage;
  } else if (power.damage && typeof power.damage === 'object') {
    const d = power.damage as {
      dice?: number | undefined;
      amount?: number | undefined;
      sides?: number | undefined;
      size?: number | undefined;
      type?: string | undefined;
      applyDuration?: boolean | undefined;
    };
    damageData = [
      {
        amount: d.dice ?? d.amount ?? 0,
        size: d.sides ?? d.size ?? 6,
        type: d.type ?? 'none',
        applyDuration: d.applyDuration ?? false,
      },
    ];
  }

  const damages =
    damageData.length > 0
      ? damageData.map((dmg) => ({
          amount: dmg.amount ?? 0,
          size: dmg.size ?? 6,
          type: dmg.type ?? 'none',
          applyDuration: dmg.applyDuration ?? false,
        }))
      : [{ amount: 0, size: 6, type: 'none', applyDuration: false }];

  const attackMode = derivePowerAttackMode({
    attackMode: power.attackMode,
    parts: savedParts,
    weapon: power.weapon,
  });

  return {
    name: power.name || '',
    description: power.description || '',
    selectedParts: loadedParts,
    selectedAdvancedParts: loadedAdvancedParts,
    actionType: power.actionType || 'basic',
    isReaction: power.isReaction || false,
    damages,
    range: power.range ? { steps: power.range.steps || 0 } : { steps: 0 },
    area: power.area
      ? {
          type: (power.area.type || 'none') as AreaConfig['type'],
          level: power.area.level || 1,
          applyDuration: power.area.applyDuration || false,
        }
      : { type: 'none', level: 1, applyDuration: false },
    duration: power.duration
      ? {
          type: (power.duration.type || 'instant') as DurationConfig['type'],
          value: power.duration.value || 1,
          applyDuration: power.duration.applyDuration || false,
          focus: power.duration.focus || false,
          noHarm: power.duration.noHarm || false,
          endsOnActivation: power.duration.endsOnActivation || false,
          sustain: power.duration.sustain || 0,
        }
      : DEFAULT_DURATION,
    attackMode,
    imageId: power.imageId ?? power.image_id ?? null,
    imageUrl: power.imageUrl ?? power.image_url ?? null,
    targetedDefenses: normalizeTargetedDefenses(
      (power as { targetedDefenses?: string[] | undefined }).targetedDefenses,
    ),
    composition: normalizePowerComposition(power.composition),
  };
}

/**
 * Pure — safe to call during render. The draft cache is cleared only after this
 * returns a library row (see useCreatorEditDraftDecision). An unknown id falls
 * through to the local draft.
 */
export function bootstrapPowerCreatorFormState(options: {
  editPowerId: string | null;
  powerParts: PowerPart[];
  rawItems: unknown[];
}): PowerCreatorFormState {
  const { editPowerId, powerParts, rawItems } = options;

  if (editPowerId) {
    const powerToEdit = rawItems.find((p) => {
      const row = p as { docId?: string | undefined; id?: string | undefined };
      return String(row.docId) === editPowerId || String(row.id) === editPowerId;
    });
    if (powerToEdit) {
      return powerLibraryRecordToFormState(powerToEdit as PowerLibraryRecord, powerParts);
    }
  }

  return restorePowerCreatorFromCache(powerParts) ?? emptyPowerCreatorFormState();
}
