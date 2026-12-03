/**
 * Pure bootstrap helpers for empowered technique creator — cache restore and
 * library load. Used at workspace mount (remount key) so hydrate logic stays
 * out of useEffect. All functions are pure / render-safe (no localStorage writes).
 */

import type { PowerPart, TechniquePart } from '@/hooks';
import type { AreaConfig, DurationConfig } from '@/lib/calculators';
import { CREATOR_CACHE_KEYS } from '@/lib/game/creator-constants';
import { readNewCreatorDraftCache } from '@/lib/game/creator-cache';
import { normalizeAttackMode, type AttackMode } from '@/lib/attack-mode';
import { normalizeTargetedDefenses } from '@/lib/game/targeted-defenses';
import {
  mapSavedEmpoweredPowerPartRows,
  mapSavedEmpoweredTechniquePartRows,
  resolveEmpoweredSavedRecord,
  type EmpoweredSavedWeapon,
} from '@/lib/calculators/empowered-saved-record';

export const EMPOWERED_TECHNIQUE_CREATOR_CACHE_KEY = CREATOR_CACHE_KEYS.EMPOWERED_TECHNIQUE;

export interface EmpoweredDamageConfig {
  amount: number;
  size: number;
  type: string;
  applyDuration?: boolean | undefined;
}

export interface EmpoweredRangeConfig {
  steps: number;
}

export interface SelectedPowerPart {
  part: PowerPart;
  op_1_lvl: number;
  op_2_lvl: number;
  op_3_lvl: number;
  applyDuration: boolean;
  selectedCategory: string;
}

export interface SelectedTechniquePart {
  part: TechniquePart;
  op_1_lvl: number;
  op_2_lvl: number;
  op_3_lvl: number;
  selectedCategory: string;
}

export interface EmpoweredTechniqueCache {
  name: string;
  description: string;
  actionType: string;
  isReaction: boolean;
  powerDamages: EmpoweredDamageConfig[];
  techniqueDamage: { amount: number; size: number };
  attackMode: AttackMode;
  range: EmpoweredRangeConfig;
  area: AreaConfig;
  duration: DurationConfig;
  selectedPowerParts: Array<{
    partId: string | number;
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
    applyDuration: boolean;
    selectedCategory: string;
  }>;
  selectedPowerAdvancedParts: Array<{
    partId: string | number;
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
    applyDuration: boolean;
    selectedCategory: string;
  }>;
  selectedTechniqueParts: Array<{
    partId: string | number;
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
    selectedCategory: string;
  }>;
  imageId?: string | null | undefined;
  imageUrl?: string | null | undefined;
  targetedDefenses?: string[] | undefined;
  timestamp: number;
}

export interface EmpoweredTechniqueFormState {
  name: string;
  description: string;
  actionType: string;
  isReaction: boolean;
  powerDamages: EmpoweredDamageConfig[];
  techniqueDamage: { amount: number; size: number };
  range: EmpoweredRangeConfig;
  area: AreaConfig;
  duration: DurationConfig;
  attackMode: AttackMode;
  selectedPowerParts: SelectedPowerPart[];
  selectedPowerAdvancedParts: SelectedPowerPart[];
  selectedTechniqueParts: SelectedTechniquePart[];
  imageId: string | null;
  imageUrl: string | null;
  targetedDefenses: string[];
  /** Legacy tied weapon. Kept so the next save does not drop a top-level or nested weapon. */
  addWeapon: EmpoweredSavedWeapon | null;
}

export type EmpoweredLibraryRecord = {
  name?: string | undefined;
  description?: string | undefined;
  empoweredTechnique?: boolean | undefined;
  actionType?: string | undefined;
  isReaction?: boolean | undefined;
  attackMode?: unknown | undefined;
  imageId?: string | null | undefined;
  image_id?: string | null | undefined;
  imageUrl?: string | null | undefined;
  image_url?: string | null | undefined;
  targetedDefenses?: string[] | undefined;
  power?: {
    parts?: Array<{
      id?: string | number | undefined;
      name?: string | undefined;
      op_1_lvl?: number | undefined;
      op_2_lvl?: number | undefined;
      op_3_lvl?: number | undefined;
      applyDuration?: boolean | undefined;
    }>;
    mechanics?: Array<{
      id?: string | number | undefined;
      name?: string | undefined;
      op_1_lvl?: number | undefined;
      op_2_lvl?: number | undefined;
      op_3_lvl?: number | undefined;
      applyDuration?: boolean | undefined;
    }>;
    autoMechanics?: Array<{
      id?: string | number | undefined;
      name?: string | undefined;
      op_1_lvl?: number | undefined;
      op_2_lvl?: number | undefined;
      op_3_lvl?: number | undefined;
      applyDuration?: boolean | undefined;
    }>;
    damage?: EmpoweredDamageConfig[] | undefined;
    range?: EmpoweredRangeConfig | undefined;
    area?: AreaConfig | undefined;
    duration?: DurationConfig | undefined;
    /** @deprecated Legacy persisted weapon reference; read-only for older rows. */
    addWeapon?: { id?: string | number | undefined; name?: string | undefined } | null;
    addWeaponPowerPart?: {
      id?: string | number | undefined;
      name?: string | undefined;
      op_1_lvl?: number | undefined;
      op_2_lvl?: number | undefined;
      op_3_lvl?: number | undefined;
    } | null;
  };
  technique?: {
    parts?: Array<{
      id?: string | number | undefined;
      name?: string | undefined;
      op_1_lvl?: number | undefined;
      op_2_lvl?: number | undefined;
      op_3_lvl?: number | undefined;
    }>;
    autoMechanics?: Array<{
      id?: string | number | undefined;
      name?: string | undefined;
      op_1_lvl?: number | undefined;
      op_2_lvl?: number | undefined;
      op_3_lvl?: number | undefined;
    }>;
    additionalDamage?: Array<{ amount?: number | undefined; size?: number | undefined }>;
  };
};

const DEFAULT_DURATION: DurationConfig = {
  type: 'instant',
  value: 1,
  applyDuration: false,
  focus: false,
  noHarm: false,
  endsOnActivation: false,
  sustain: 0,
};

function emptyEmpoweredTechniqueFormState(): EmpoweredTechniqueFormState {
  return {
    name: '',
    description: '',
    actionType: 'basic',
    isReaction: false,
    powerDamages: [{ amount: 0, size: 6, type: 'none', applyDuration: false }],
    techniqueDamage: { amount: 0, size: 6 },
    range: { steps: 0 },
    area: { type: 'none', level: 1, applyDuration: false },
    duration: DEFAULT_DURATION,
    attackMode: 'none',
    selectedPowerParts: [],
    selectedPowerAdvancedParts: [],
    selectedTechniqueParts: [],
    imageId: null,
    imageUrl: null,
    targetedDefenses: [],
    addWeapon: null,
  };
}

function restoreEmpoweredTechniqueFromCache(
  powerParts: PowerPart[],
  techniqueParts: TechniquePart[],
): EmpoweredTechniqueFormState | null {
  const parsed = readNewCreatorDraftCache<EmpoweredTechniqueCache>(
    EMPOWERED_TECHNIQUE_CREATOR_CACHE_KEY,
  );
  if (!parsed) return null;

  const base = emptyEmpoweredTechniqueFormState();

  return {
    name: parsed.name || '',
    description: parsed.description || '',
    actionType: parsed.actionType || 'basic',
    isReaction: Boolean(parsed.isReaction),
    powerDamages: parsed.powerDamages || base.powerDamages,
    techniqueDamage: parsed.techniqueDamage || base.techniqueDamage,
    range: parsed.range || base.range,
    area: parsed.area || base.area,
    duration: parsed.duration || base.duration,
    attackMode: normalizeAttackMode(parsed.attackMode) ?? 'none',
    selectedPowerParts: mapSavedEmpoweredPowerPartRows(
      parsed.selectedPowerParts || [],
      powerParts,
      false,
    ),
    selectedPowerAdvancedParts: mapSavedEmpoweredPowerPartRows(
      parsed.selectedPowerAdvancedParts || [],
      powerParts,
      false,
    ),
    selectedTechniqueParts: mapSavedEmpoweredTechniquePartRows(
      parsed.selectedTechniqueParts || [],
      techniqueParts,
      false,
    ),
    imageId: parsed.imageId ?? null,
    imageUrl: parsed.imageUrl ?? null,
    targetedDefenses: normalizeTargetedDefenses(parsed.targetedDefenses),
    addWeapon: null,
  };
}

/** Returns null when the record is not an empowered technique (parity with old guard). */
export function empoweredLibraryRecordToFormState(
  doc: unknown,
  powerParts: PowerPart[],
  techniqueParts: TechniquePart[],
): EmpoweredTechniqueFormState | null {
  const data = doc as EmpoweredLibraryRecord;
  if (!data.empoweredTechnique) return null;

  const resolved = resolveEmpoweredSavedRecord(doc);

  return {
    name: data.name || '',
    description: data.description || '',
    actionType: resolved.actionType,
    isReaction: resolved.isReaction,
    powerDamages: resolved.powerDamages,
    techniqueDamage: resolved.techniqueDamage ?? { amount: 0, size: 6 },
    range: resolved.range,
    area: resolved.area,
    duration: resolved.duration,
    attackMode: resolved.attackMode,
    selectedPowerParts: mapSavedEmpoweredPowerPartRows(resolved.powerPartRows, powerParts, true),
    selectedPowerAdvancedParts: mapSavedEmpoweredPowerPartRows(
      resolved.powerMechanicRows,
      powerParts,
      true,
    ),
    selectedTechniqueParts: mapSavedEmpoweredTechniquePartRows(
      resolved.techniquePartRows,
      techniqueParts,
      true,
    ),
    imageId: data.imageId ?? data.image_id ?? null,
    imageUrl: data.imageUrl ?? data.image_url ?? null,
    targetedDefenses: normalizeTargetedDefenses(data.targetedDefenses),
    addWeapon: resolved.weapon,
  };
}

export function bootstrapEmpoweredTechniqueFormState(options: {
  editId: string | null;
  powerParts: PowerPart[];
  techniqueParts: TechniquePart[];
  rawItems: unknown[];
}): EmpoweredTechniqueFormState {
  const { editId, powerParts, techniqueParts, rawItems } = options;

  if (editId) {
    const match = rawItems.find(
      (item) =>
        String((item as { docId?: string | undefined; id?: string | undefined }).docId) ===
          editId ||
        String((item as { docId?: string | undefined; id?: string | undefined }).id) === editId,
    );
    if (match) {
      return (
        empoweredLibraryRecordToFormState(match, powerParts, techniqueParts) ??
        emptyEmpoweredTechniqueFormState()
      );
    }
  }

  return (
    restoreEmpoweredTechniqueFromCache(powerParts, techniqueParts) ??
    emptyEmpoweredTechniqueFormState()
  );
}
