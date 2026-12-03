/**
 * One saved empowered-technique mapping for the creator bootstrap and library readers.
 * Legacy rows may store duration, parts, damage, and weapon on the top-level record.
 * Nested `power` / `technique` fields win when they are present.
 */

import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { deriveEmpoweredAttackMode, type AttackMode } from '@/lib/attack-mode';
import { dedupeSavedParts } from '@/lib/game/dedupe-saved-parts';
import { findByIdOrName, PART_IDS } from '@/lib/id-constants';
import {
  calculateEmpoweredTechniqueCosts,
  type EmpoweredTechniqueCostResult,
} from './empowered-technique-calc';
import { pickCheaperEnPart, toEmpoweredAutoMechanicPart } from './empowered-overlap-parts';
import {
  buildMechanicParts,
  type AreaConfig,
  type DurationConfig,
  type MechanicPartResult,
} from './mechanic-builder';
import type { PowerPartPayload } from './power-calc';
import type { TechniquePartPayload } from './technique-calc';

export type EmpoweredSavedWeapon = {
  id?: string | number | undefined;
  name?: string | undefined;
};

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

type EmpoweredSavedDamageConfig = {
  amount: number;
  size: number;
  type: string;
  applyDuration?: boolean | undefined;
};

type EmpoweredSavedRangeConfig = {
  steps: number;
};

type EmpoweredSavedPowerPart = {
  part: PowerPart;
  op_1_lvl: number;
  op_2_lvl: number;
  op_3_lvl: number;
  applyDuration: boolean;
  selectedCategory: string;
};

type EmpoweredSavedTechniquePart = {
  part: TechniquePart;
  op_1_lvl: number;
  op_2_lvl: number;
  op_3_lvl: number;
  selectedCategory: string;
};

type BuildEmpoweredTechniqueCostPayloadsInput = {
  actionType: string;
  isReaction: boolean;
  powerDamages: EmpoweredSavedDamageConfig[];
  techniqueDamage: { amount: number; size: number };
  range: EmpoweredSavedRangeConfig;
  area: AreaConfig;
  duration: DurationConfig;
  attackMode: AttackMode;
  selectedPowerParts: Array<{
    part: PowerPart;
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
    applyDuration: boolean;
  }>;
  selectedPowerAdvancedParts: Array<{
    part: PowerPart;
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
    applyDuration: boolean;
  }>;
  selectedTechniqueParts: Array<{
    part: TechniquePart;
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
  }>;
  powerParts: PowerPart[];
  techniqueParts: TechniquePart[];
};

type EmpoweredTechniqueBuiltPayloads = {
  powerMechanicParts: MechanicPartResult[];
  techniqueDamageMechanicParts: MechanicPartResult[];
  attackModePowerPart: ReturnType<typeof toEmpoweredAutoMechanicPart> | null;
  attackModeTechniquePart: ReturnType<typeof toEmpoweredAutoMechanicPart> | null;
  powerPayload: PowerPartPayload[];
  techniquePayload: TechniquePartPayload[];
};

type ResolvedEmpoweredSavedRecord = {
  name: string;
  description: string;
  actionType: string;
  isReaction: boolean;
  attackMode: AttackMode;
  weapon: EmpoweredSavedWeapon | null;
  /** Duration actually stored on the row (nested, else legacy top-level). Null when neither is set. */
  savedDuration: DurationConfig | null;
  duration: DurationConfig;
  range: EmpoweredSavedRangeConfig;
  area: AreaConfig;
  powerDamages: EmpoweredSavedDamageConfig[];
  techniqueDamage: { amount: number; size: number } | undefined;
  powerPartRows: EmpoweredSavedPartRow[];
  powerMechanicRows: EmpoweredSavedPartRow[];
  techniquePartRows: EmpoweredSavedPartRow[];
  power: Record<string, unknown>;
  technique: Record<string, unknown>;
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

const DEFAULT_POWER_DAMAGE: EmpoweredSavedDamageConfig[] = [
  { amount: 0, size: 6, type: 'none', applyDuration: false },
];

const DEFAULT_AREA: AreaConfig = { type: 'none', level: 1, applyDuration: false };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function partRows(value: unknown): EmpoweredSavedPartRow[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (row): row is EmpoweredSavedPartRow => Boolean(row) && typeof row === 'object',
  );
}

function rowKey(row: EmpoweredSavedPartRow): string {
  const id = row.partId ?? row.id;
  if (id != null && String(id) !== '') return `id:${String(id)}`;
  const name = String(row.name ?? '')
    .trim()
    .toLowerCase();
  return name ? `name:${name}` : '';
}

/** Keep every nested row. Append a legacy row only when that id or name is not already there. */
function appendLegacyRows(
  primary: EmpoweredSavedPartRow[],
  extra: EmpoweredSavedPartRow[],
): EmpoweredSavedPartRow[] {
  const seen = new Set(primary.map(rowKey).filter(Boolean));
  const merged = [...primary];
  for (const row of extra) {
    const key = rowKey(row);
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    merged.push(row);
  }
  return merged;
}

function asDuration(value: unknown): DurationConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as DurationConfig;
  if (!row.type) return null;
  return row;
}

function asRange(value: unknown): EmpoweredSavedRangeConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const steps = (value as { steps?: unknown }).steps;
  if (typeof steps !== 'number') return null;
  return { steps };
}

function asArea(value: unknown): AreaConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as { type?: unknown; level?: unknown; applyDuration?: unknown };
  if (typeof row.type !== 'string') return null;
  return {
    type: row.type as AreaConfig['type'],
    level: typeof row.level === 'number' ? row.level : 1,
    applyDuration: row.applyDuration === true,
  };
}

function asWeapon(value: unknown): EmpoweredSavedWeapon | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as EmpoweredSavedWeapon;
  if (row.id == null && !String(row.name ?? '').trim()) return null;
  return { id: row.id, name: row.name };
}

function damageRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter(
      (row): row is Record<string, unknown> =>
        Boolean(row) && typeof row === 'object' && !Array.isArray(row),
    );
  }
  if (value && typeof value === 'object') return [value as Record<string, unknown>];
  return [];
}

/**
 * `bodyToColumnar` writes the damage column from `body.damage ?? power.damage`.
 * `rowToItem` copies that column back onto top-level `damage`. When the save
 * had no top-level damage, the loaded value is a copy of `power.damage`.
 */
function damageColumnMirrorsPower(top: unknown, powerDamage: unknown): boolean {
  const left = damageRows(top);
  const right = damageRows(powerDamage);
  if (left.length === 0 || right.length === 0 || left.length !== right.length) return false;
  return left.every((row, index) => {
    const other = right[index];
    if (!other) return false;
    const keys = new Set([...Object.keys(row), ...Object.keys(other)]);
    for (const key of keys) {
      if (row[key] !== other[key]) return false;
    }
    return true;
  });
}

function diceFrom(source: unknown): { amount: number; size: number } | undefined {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return undefined;
  const row = source as { amount?: number | undefined; size?: number | undefined };
  return { amount: Number(row.amount ?? 0), size: Number(row.size ?? 6) };
}

function readTechniqueDamage(
  raw: Record<string, unknown>,
  power: Record<string, unknown>,
  technique: Record<string, unknown>,
): { amount: number; size: number } | undefined {
  const additional = Array.isArray(technique.additionalDamage)
    ? technique.additionalDamage[0]
    : undefined;
  if (additional && typeof additional === 'object' && !Array.isArray(additional)) {
    return diceFrom(additional);
  }
  if (damageColumnMirrorsPower(raw.damage, power.damage)) return undefined;
  const top = raw.damage;
  const topRow = Array.isArray(top) ? top[0] : top;
  return diceFrom(topRow);
}

/**
 * `bodyToColumnar` writes durationType/durationValue from `body.duration ?? power.duration`.
 * `rowToItem` copies those columns onto top-level `duration`. Matching type and value
 * means that copy, not a second duration. A top-level duration with no nested
 * `power.duration` is legacy and is kept.
 */
function durationColumnMirrorsPower(
  top: DurationConfig | null,
  nested: DurationConfig | null,
): boolean {
  if (!top || !nested) return false;
  return top.type === nested.type && (top.value ?? 0) === (nested.value ?? 0);
}

function legacyDuration(
  nested: DurationConfig | null,
  top: DurationConfig | null,
): DurationConfig | null {
  if (durationColumnMirrorsPower(top, nested)) return nested;
  return nested ?? top;
}

export function resolveEmpoweredSavedRecord(item: unknown): ResolvedEmpoweredSavedRecord {
  const raw = asRecord(item);
  const power = asRecord(raw.power);
  const technique = asRecord(raw.technique);
  const savedDuration = legacyDuration(asDuration(power.duration), asDuration(raw.duration));
  const weapon = asWeapon(power.addWeapon) ?? asWeapon(raw.weapon);
  const powerPartRows = partRows(power.parts);
  const powerMechanicRows = partRows(power.mechanics);
  const techniquePartRows = appendLegacyRows(partRows(technique.parts), partRows(raw.parts));
  const addWeaponPowerPart = asRecord(power.addWeaponPowerPart);
  const attackMode = deriveEmpoweredAttackMode({
    attackMode: raw.attackMode,
    parts: [
      ...powerPartRows,
      ...powerMechanicRows,
      ...partRows(power.autoMechanics),
      ...(Object.keys(addWeaponPowerPart).length > 0
        ? [addWeaponPowerPart as EmpoweredSavedPartRow]
        : []),
      ...techniquePartRows,
      ...partRows(technique.autoMechanics),
    ],
    weapon,
  });
  const powerDamage = Array.isArray(power.damage)
    ? power.damage.filter(
        (row): row is EmpoweredSavedDamageConfig => Boolean(row) && typeof row === 'object',
      )
    : [];

  return {
    name: String(raw.name ?? ''),
    description: String(raw.description ?? ''),
    actionType: String(raw.actionType ?? 'basic'),
    isReaction: raw.isReaction === true,
    attackMode,
    weapon,
    savedDuration,
    duration: savedDuration ?? DEFAULT_DURATION,
    range: asRange(power.range) ?? { steps: 0 },
    area: asArea(power.area) ?? DEFAULT_AREA,
    powerDamages: powerDamage.length > 0 ? powerDamage : DEFAULT_POWER_DAMAGE,
    techniqueDamage: readTechniqueDamage(raw, power, technique),
    powerPartRows,
    powerMechanicRows,
    techniquePartRows,
    power,
    technique,
  };
}

export function mapSavedEmpoweredPowerPartRows(
  rows: EmpoweredSavedPartRow[],
  powerParts: PowerPart[],
  matchByName: boolean,
): EmpoweredSavedPowerPart[] {
  return rows
    .map((row) => {
      const key = row.partId ?? row.id;
      // Id first. A repeated power-part name must not replace the saved id.
      const part = findByIdOrName(
        powerParts,
        matchByName ? { id: key, name: row.name } : { id: key },
      );
      if (!part) return null;
      return {
        part,
        op_1_lvl: row.op_1_lvl || 0,
        op_2_lvl: row.op_2_lvl || 0,
        op_3_lvl: row.op_3_lvl || 0,
        applyDuration: row.applyDuration || false,
        selectedCategory: row.selectedCategory ?? (part.category || 'any'),
      };
    })
    .filter((row): row is EmpoweredSavedPowerPart => row !== null);
}

export function mapSavedEmpoweredTechniquePartRows(
  rows: EmpoweredSavedPartRow[],
  techniqueParts: TechniquePart[],
  matchByName: boolean,
): EmpoweredSavedTechniquePart[] {
  return rows
    .map((row) => {
      const key = row.partId ?? row.id;
      // Id first. A repeated technique-part name must not replace the saved id.
      const part = findByIdOrName(
        techniqueParts,
        matchByName ? { id: key, name: row.name } : { id: key },
      );
      if (!part) return null;
      return {
        part,
        op_1_lvl: row.op_1_lvl || 0,
        op_2_lvl: row.op_2_lvl || 0,
        op_3_lvl: row.op_3_lvl || 0,
        selectedCategory: row.selectedCategory ?? (part.category || 'any'),
      };
    })
    .filter((row): row is EmpoweredSavedTechniquePart => row !== null);
}

function empoweredSavedRecordToCostInput(
  item: unknown,
  powerParts: PowerPart[],
  techniqueParts: TechniquePart[],
): BuildEmpoweredTechniqueCostPayloadsInput {
  const resolved = resolveEmpoweredSavedRecord(item);
  return {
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
    powerParts,
    techniqueParts,
  };
}

/** Same payload assembly the empowered creator hook uses for live costs and for save. */
export function buildEmpoweredTechniqueCostPayloads(
  input: BuildEmpoweredTechniqueCostPayloadsInput,
): EmpoweredTechniqueBuiltPayloads {
  const {
    actionType,
    isReaction,
    powerDamages,
    techniqueDamage,
    range,
    area,
    duration,
    attackMode,
    selectedPowerParts,
    selectedPowerAdvancedParts,
    selectedTechniqueParts,
    powerParts,
    techniqueParts,
  } = input;

  const powerMechanicParts = buildMechanicParts({
    creatorType: 'power',
    partsDb: powerParts,
    action: { type: actionType, isReaction },
    powerDamage: powerDamages.map((damage) => ({
      type: damage.type,
      diceAmount: damage.amount,
      dieSize: damage.size,
      applyDuration: damage.applyDuration ?? false,
    })),
    range: { steps: range.steps },
    area:
      area.type !== 'none'
        ? { type: area.type, level: area.level, applyDuration: area.applyDuration ?? false }
        : undefined,
    duration:
      duration.type !== 'instant'
        ? {
            type: duration.type,
            value: duration.value,
            applyDuration: duration.applyDuration ?? false,
            focus: duration.focus,
            noHarm: duration.noHarm,
            endsOnActivation: duration.endsOnActivation,
            sustain: duration.sustain,
          }
        : undefined,
  });

  const techniqueDamageMechanicParts = buildMechanicParts({
    creatorType: 'technique',
    partsDb: techniqueParts,
    techniqueDamage:
      techniqueDamage.amount > 0
        ? { diceAmount: techniqueDamage.amount, dieSize: techniqueDamage.size }
        : undefined,
  });

  let attackModePowerPart: ReturnType<typeof toEmpoweredAutoMechanicPart> | null = null;
  let attackModeTechniquePart: ReturnType<typeof toEmpoweredAutoMechanicPart> | null = null;

  if (attackMode === 'weapon') {
    const powerWeapon = findByIdOrName(powerParts, {
      id: PART_IDS.ADD_WEAPON_TO_POWER,
      name: 'Add Weapon to Power',
    });
    const techniqueWeapon = findByIdOrName(techniqueParts, {
      id: PART_IDS.ADD_WEAPON_TO_TECHNIQUE,
      name: 'Add Weapon to Technique',
    });
    const picked = pickCheaperEnPart([
      powerWeapon ? { side: 'power' as const, part: powerWeapon } : null,
      techniqueWeapon ? { side: 'technique' as const, part: techniqueWeapon } : null,
    ]);
    if (picked) {
      const row = toEmpoweredAutoMechanicPart(picked.part);
      if (picked.side === 'power') attackModePowerPart = row;
      else attackModeTechniquePart = row;
    }
  } else if (attackMode === 'none') {
    const noAttack = findByIdOrName(techniqueParts, {
      id: PART_IDS.NO_ATTACK,
      name: 'No Attack',
    });
    if (noAttack?.mechanic) {
      attackModeTechniquePart = toEmpoweredAutoMechanicPart(noAttack);
    }
  }

  const powerPayload: PowerPartPayload[] = [
    ...selectedPowerParts.map((selected) => ({
      part: selected.part,
      op_1_lvl: selected.op_1_lvl,
      op_2_lvl: selected.op_2_lvl,
      op_3_lvl: selected.op_3_lvl,
      applyDuration: selected.applyDuration,
    })),
    ...selectedPowerAdvancedParts.map((selected) => ({
      part: selected.part,
      op_1_lvl: selected.op_1_lvl,
      op_2_lvl: selected.op_2_lvl,
      op_3_lvl: selected.op_3_lvl,
      applyDuration: selected.applyDuration,
    })),
    ...powerMechanicParts,
    ...(attackModePowerPart ? [attackModePowerPart] : []),
  ];

  const techniquePayload: TechniquePartPayload[] = [
    ...selectedTechniqueParts.map((selected) => ({
      part: selected.part,
      id: Number(selected.part.id),
      name: selected.part.name,
      op_1_lvl: selected.op_1_lvl,
      op_2_lvl: selected.op_2_lvl,
      op_3_lvl: selected.op_3_lvl,
    })),
    ...techniqueDamageMechanicParts.map((part) => ({
      id: Number(part.id),
      name: part.name,
      op_1_lvl: part.op_1_lvl,
      op_2_lvl: part.op_2_lvl,
      op_3_lvl: part.op_3_lvl,
    })),
    ...(attackModeTechniquePart
      ? [
          {
            id: Number(attackModeTechniquePart.id),
            name: attackModeTechniquePart.name,
            op_1_lvl: attackModeTechniquePart.op_1_lvl,
            op_2_lvl: attackModeTechniquePart.op_2_lvl,
            op_3_lvl: attackModeTechniquePart.op_3_lvl,
          },
        ]
      : []),
  ];

  return {
    powerMechanicParts,
    techniqueDamageMechanicParts,
    attackModePowerPart,
    attackModeTechniquePart,
    powerPayload,
    techniquePayload,
  };
}

export function deriveEmpoweredTechniqueCostsFromSaved(
  item: unknown,
  powerParts: PowerPart[],
  techniqueParts: TechniquePart[],
): EmpoweredTechniqueCostResult {
  const input = empoweredSavedRecordToCostInput(item, powerParts, techniqueParts);
  const built = buildEmpoweredTechniqueCostPayloads(input);
  return calculateEmpoweredTechniqueCosts({
    powerPartsPayload: built.powerPayload,
    techniquePartsPayload: built.techniquePayload,
    powerPartsDb: powerParts,
    techniquePartsDb: techniqueParts,
  });
}

type EmpoweredTechniqueSaveState = {
  name: string;
  description: string;
  actionType: string;
  isReaction: boolean;
  attackMode: AttackMode;
  targetedDefenses: string[];
  imageId: string | null;
  imageUrl: string | null;
  powerDamages: EmpoweredSavedDamageConfig[];
  techniqueDamage: { amount: number; size: number };
  range: EmpoweredSavedRangeConfig;
  area: AreaConfig;
  duration: DurationConfig;
  selectedPowerParts: Array<{
    part: { id: string | number; name: string };
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
    applyDuration: boolean;
  }>;
  selectedPowerAdvancedParts: Array<{
    part: { id: string | number; name: string };
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
    applyDuration: boolean;
  }>;
  selectedTechniqueParts: Array<{
    part: { id: string | number; name: string };
    op_1_lvl: number;
    op_2_lvl: number;
    op_3_lvl: number;
  }>;
  powerMechanicParts: MechanicPartResult[];
  techniqueDamageMechanicParts: MechanicPartResult[];
  attackModePowerPart: ReturnType<typeof toEmpoweredAutoMechanicPart> | null;
  attackModeTechniquePart: ReturnType<typeof toEmpoweredAutoMechanicPart> | null;
  addWeapon: EmpoweredSavedWeapon | null;
};

/** Library body written by the empowered creator. Omits `totals`; nested fields keep legacy merges. */
export function buildEmpoweredTechniqueSavePayload(state: EmpoweredTechniqueSaveState): {
  name: string;
  data: Record<string, unknown>;
} {
  const name = state.name.trim();
  const powerPartsToSave = state.selectedPowerParts.map((selected) => ({
    id: Number(selected.part.id),
    name: selected.part.name,
    op_1_lvl: selected.op_1_lvl,
    op_2_lvl: selected.op_2_lvl,
    op_3_lvl: selected.op_3_lvl,
    applyDuration: selected.applyDuration,
  }));
  const powerAdvancedToSave = state.selectedPowerAdvancedParts.map((selected) => ({
    id: Number(selected.part.id),
    name: selected.part.name,
    op_1_lvl: selected.op_1_lvl,
    op_2_lvl: selected.op_2_lvl,
    op_3_lvl: selected.op_3_lvl,
    applyDuration: selected.applyDuration,
    isAdvanced: true,
  }));
  const techniquePartsToSave = state.selectedTechniqueParts.map((selected) => ({
    id: Number(selected.part.id),
    name: selected.part.name,
    op_1_lvl: selected.op_1_lvl,
    op_2_lvl: selected.op_2_lvl,
    op_3_lvl: selected.op_3_lvl,
  }));

  return {
    name,
    data: {
      name,
      description: state.description.trim(),
      empoweredTechnique: true,
      actionType: state.actionType,
      isReaction: state.isReaction,
      attackMode: state.attackMode,
      ...(state.targetedDefenses.length > 0 ? { targetedDefenses: state.targetedDefenses } : {}),
      ...(state.imageId ? { imageId: state.imageId } : {}),
      ...(state.imageUrl ? { imageUrl: state.imageUrl } : {}),
      power: {
        parts: powerPartsToSave,
        mechanics: powerAdvancedToSave,
        autoMechanics: dedupeSavedParts(state.powerMechanicParts),
        damage: state.powerDamages.filter((damage) => damage.type !== 'none' && damage.amount > 0),
        range: state.range,
        area: state.area,
        duration: state.duration,
        addWeaponPowerPart: state.attackModePowerPart,
        ...(state.addWeapon ? { addWeapon: state.addWeapon } : {}),
      },
      technique: {
        parts: techniquePartsToSave,
        additionalDamage:
          state.techniqueDamage.amount > 0
            ? [{ amount: state.techniqueDamage.amount, size: state.techniqueDamage.size }]
            : [],
        autoMechanics: dedupeSavedParts([
          ...state.techniqueDamageMechanicParts,
          ...(state.attackModeTechniquePart ? [state.attackModeTechniquePart] : []),
        ]),
      },
    },
  };
}
