/**
 * Shared saved empowered-technique → cost-payload input (creator bootstrap + library readers).
 */

import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { deriveEmpoweredAttackMode, type AttackMode } from '@/lib/attack-mode';
import { findByIdOrName } from '@/lib/id-constants';
import type { AreaConfig, DurationConfig } from './mechanic-builder';
import type {
  BuildEmpoweredTechniqueCostPayloadsInput,
  EmpoweredDamageConfig,
  EmpoweredRangeConfig,
  EmpoweredSelectedPowerPart,
  EmpoweredSelectedTechniquePart,
} from './empowered-technique-payload';

export type EmpoweredSavedPartRow = {
  id?: number | string | undefined;
  partId?: number | string | undefined;
  name?: string | undefined;
  op_1_lvl?: number | undefined;
  op_2_lvl?: number | undefined;
  op_3_lvl?: number | undefined;
  applyDuration?: boolean | undefined;
  selectedCategory?: string | undefined;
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

function mapSavedEmpoweredPowerPartRows(
  rows: EmpoweredSavedPartRow[],
  powerParts: PowerPart[],
  matchByName = true,
): EmpoweredSelectedPowerPart[] {
  return rows
    .map((row) => {
      const key = row.partId ?? row.id;
      const part = findByIdOrName(
        powerParts,
        matchByName ? { id: key, name: row.name } : { id: key },
      );
      if (!part) return null;
      return {
        part,
        op_1_lvl: row.op_1_lvl ?? 0,
        op_2_lvl: row.op_2_lvl ?? 0,
        op_3_lvl: row.op_3_lvl ?? 0,
        applyDuration: row.applyDuration ?? false,
      };
    })
    .filter((row): row is EmpoweredSelectedPowerPart => row !== null);
}

function mapSavedEmpoweredTechniquePartRows(
  rows: EmpoweredSavedPartRow[],
  techniqueParts: TechniquePart[],
  matchByName = true,
): EmpoweredSelectedTechniquePart[] {
  return rows
    .map((row) => {
      const key = row.partId ?? row.id;
      const part = findByIdOrName(
        techniqueParts,
        matchByName ? { id: key, name: row.name } : { id: key },
      );
      if (!part) return null;
      return {
        part,
        op_1_lvl: row.op_1_lvl ?? 0,
        op_2_lvl: row.op_2_lvl ?? 0,
        op_3_lvl: row.op_3_lvl ?? 0,
      };
    })
    .filter((row): row is EmpoweredSelectedTechniquePart => row !== null);
}

function attackModeFromSavedRecord(
  raw: Record<string, unknown>,
  power: Record<string, unknown>,
): AttackMode {
  const addWeaponPowerPart = power.addWeaponPowerPart as EmpoweredSavedPartRow | undefined;
  const technique = (raw.technique ?? {}) as Record<string, unknown>;
  return deriveEmpoweredAttackMode({
    attackMode: raw.attackMode,
    parts: [
      ...(((power.parts as EmpoweredSavedPartRow[]) ?? []) as EmpoweredSavedPartRow[]),
      ...(((power.mechanics as EmpoweredSavedPartRow[]) ?? []) as EmpoweredSavedPartRow[]),
      ...(((power.autoMechanics as EmpoweredSavedPartRow[]) ?? []) as EmpoweredSavedPartRow[]),
      ...(addWeaponPowerPart ? [addWeaponPowerPart] : []),
      ...(((technique.parts as EmpoweredSavedPartRow[]) ?? []) as EmpoweredSavedPartRow[]),
      ...(((technique.autoMechanics as EmpoweredSavedPartRow[]) ?? []) as EmpoweredSavedPartRow[]),
    ],
    weapon:
      (power.addWeapon as { id?: string | number; name?: string } | null | undefined) ??
      (raw.addWeapon as { id?: string | number; name?: string } | null | undefined) ??
      null,
  });
}

function isDefaultEmpoweredDuration(duration: DurationConfig): boolean {
  return (
    duration.type === 'instant' &&
    duration.value === 1 &&
    !duration.applyDuration &&
    !duration.focus &&
    !duration.noHarm &&
    !duration.endsOnActivation &&
    (duration.sustain ?? 0) === 0
  );
}

/** True when the saved row has no cost-bearing configuration (dash energy). */
export function empoweredSavedRecordHasZeroParts(
  item: unknown,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
): boolean {
  const input = buildEmpoweredTechniqueCostPayloadsInputFromSaved(
    item,
    powerPartsDb,
    techniquePartsDb,
  );
  if (!input) return true;

  if (
    input.selectedPowerParts.length > 0 ||
    input.selectedPowerAdvancedParts.length > 0 ||
    input.selectedTechniqueParts.length > 0
  ) {
    return false;
  }

  if (input.powerDamages.some((damage) => damage.amount > 0 && damage.type !== 'none')) {
    return false;
  }
  if (input.techniqueDamage.amount > 0) {
    return false;
  }
  if (input.range.steps > 0) {
    return false;
  }
  if (input.area.type !== 'none') {
    return false;
  }
  if (!isDefaultEmpoweredDuration(input.duration)) {
    return false;
  }
  if (input.actionType !== 'basic' || input.isReaction) {
    return false;
  }

  const raw = item as Record<string, unknown>;
  const power = (raw.power ?? {}) as Record<string, unknown>;
  const technique = (raw.technique ?? {}) as Record<string, unknown>;
  const persistedAuto =
    ((power.autoMechanics as unknown[]) ?? []).length +
    ((technique.autoMechanics as unknown[]) ?? []).length;
  if (persistedAuto > 0) {
    return false;
  }

  return true;
}

export function buildEmpoweredTechniqueCostPayloadsInputFromSaved(
  item: unknown,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
): BuildEmpoweredTechniqueCostPayloadsInput | null {
  if (!powerPartsDb.length || !techniquePartsDb.length) return null;

  const raw = item as Record<string, unknown>;
  const power = (raw.power ?? {}) as Record<string, unknown>;
  const technique = (raw.technique ?? {}) as Record<string, unknown>;
  const additional = Array.isArray(technique.additionalDamage)
    ? (technique.additionalDamage[0] as { amount?: number; size?: number } | undefined)
    : undefined;

  const defaultDamage: EmpoweredDamageConfig[] = [
    { amount: 0, size: 6, type: 'none', applyDuration: false },
  ];

  return {
    actionType: String(raw.actionType ?? 'basic'),
    isReaction: raw.isReaction === true,
    powerDamages: Array.isArray(power.damage)
      ? (power.damage as EmpoweredDamageConfig[])
      : defaultDamage,
    techniqueDamage: {
      amount: additional?.amount ?? 0,
      size: additional?.size ?? 6,
    },
    range: (power.range as EmpoweredRangeConfig) ?? { steps: 0 },
    area: (power.area as AreaConfig) ?? { type: 'none', level: 1, applyDuration: false },
    duration: (power.duration ?? raw.duration ?? DEFAULT_DURATION) as DurationConfig,
    attackMode: attackModeFromSavedRecord(raw, power),
    selectedPowerParts: mapSavedEmpoweredPowerPartRows(
      (power.parts as EmpoweredSavedPartRow[]) ?? [],
      powerPartsDb,
    ),
    selectedPowerAdvancedParts: mapSavedEmpoweredPowerPartRows(
      (power.mechanics as EmpoweredSavedPartRow[]) ?? [],
      powerPartsDb,
    ),
    selectedTechniqueParts: mapSavedEmpoweredTechniquePartRows(
      (technique.parts as EmpoweredSavedPartRow[]) ?? [],
      techniquePartsDb,
    ),
    powerParts: powerPartsDb,
    techniqueParts: techniquePartsDb,
  };
}
