/**
 * Shared empowered-technique display helpers — nested power + technique part chips.
 * Used by Library (Realms + My), load/add USM, and advanced creator empowered tab.
 */

import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import {
  deriveEmpoweredTechniqueCostsFromSaved,
  resolveEmpoweredSavedRecord,
  type EmpoweredSavedPartRow,
} from '@/lib/calculators/empowered-saved-record';
import { derivePowerDisplay, type PowerDocument } from '@/lib/calculators/power-calc';
import { deriveTechniqueDisplay, type TechniqueDocument } from '@/lib/calculators/technique-calc';
import type { ChipData } from '@/components/patterns/list/grid-list-row-types';
import { partChipsFromDisplay } from '@/lib/chip/part-chips-from-display';
import { partsProficienciesSection } from '@/lib/chip/list-row-metadata';
import type { MetadataDetailSection } from '@/lib/chip/list-row-metadata';
import { dedupeSavedParts } from '@/lib/game/dedupe-saved-parts';

type EmpoweredRecord = Record<string, unknown>;

function asRecord(value: unknown): EmpoweredRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as EmpoweredRecord)
    : {};
}

function collectEmpoweredPowerSavedParts(power: EmpoweredRecord): PowerDocument['parts'] {
  const parts: unknown[] = [];
  if (Array.isArray(power.parts)) parts.push(...power.parts);
  if (Array.isArray(power.mechanics)) parts.push(...power.mechanics);
  if (power.addWeaponPowerPart) parts.push(power.addWeaponPowerPart);
  return dedupeSavedParts(parts as NonNullable<PowerDocument['parts']>);
}

function techniqueChipParts(resolved: ReturnType<typeof resolveEmpoweredSavedRecord>) {
  const auto = Array.isArray(resolved.technique.autoMechanics)
    ? (resolved.technique.autoMechanics as EmpoweredSavedPartRow[])
    : [];
  return dedupeSavedParts([...resolved.techniquePartRows, ...auto] as NonNullable<
    TechniqueDocument['parts']
  >);
}

/** Build a PowerDocument from an empowered technique's nested `power` payload. */
export function buildEmpoweredPowerDocument(item: unknown): PowerDocument {
  const resolved = resolveEmpoweredSavedRecord(item);
  return {
    name: resolved.name,
    description: resolved.description,
    parts: collectEmpoweredPowerSavedParts(resolved.power),
    actionType: resolved.actionType,
    isReaction: resolved.isReaction,
    damage: Array.isArray(resolved.power.damage)
      ? (resolved.power.damage as PowerDocument['damage'])
      : undefined,
    range: resolved.power.range as PowerDocument['range'],
    area: resolved.power.area as PowerDocument['area'],
    duration: (resolved.savedDuration ?? undefined) as PowerDocument['duration'],
  };
}

/** Build a TechniqueDocument from an empowered technique's nested `technique` payload. */
export function buildEmpoweredTechniqueDocument(item: unknown): TechniqueDocument {
  const resolved = resolveEmpoweredSavedRecord(item);
  const raw = asRecord(item);
  return {
    name: resolved.name,
    description: resolved.description,
    parts: techniqueChipParts(resolved),
    actionType: resolved.actionType,
    isReaction: resolved.isReaction,
    attackMode: resolved.attackMode,
    weaponName: typeof raw.weaponName === 'string' ? raw.weaponName : undefined,
    weapon: resolved.weapon ?? undefined,
    damage: resolved.techniqueDamage,
  };
}

/** Recomputed empowered EN and TP. Does not read stored `totals`. */
export function deriveEmpoweredTechniqueDisplay(
  item: unknown,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
) {
  const resolved = resolveEmpoweredSavedRecord(item);
  const costs = deriveEmpoweredTechniqueCostsFromSaved(item, powerPartsDb, techniquePartsDb);
  return {
    energy: costs.totalEnergy,
    tp: costs.totalTP,
    savedDuration: resolved.savedDuration,
    attackMode: resolved.attackMode,
  };
}

/** Power + technique part chips for empowered library rows and USM detail sections. */
export function deriveEmpoweredTechniquePartChips(
  item: unknown,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
  opts?: { stripOptionSuffix?: boolean | undefined },
): ChipData[] {
  const powerDisplay = derivePowerDisplay(buildEmpoweredPowerDocument(item), powerPartsDb);
  const techniqueDisplay = deriveTechniqueDisplay(
    buildEmpoweredTechniqueDocument(item),
    techniquePartsDb,
  );
  const powerChips = partChipsFromDisplay(powerDisplay.partChips, opts);
  const techniqueChips = partChipsFromDisplay(techniqueDisplay.partChips, opts);
  return [...powerChips, ...techniqueChips];
}

/** Collapsed Parts & Proficiencies section for empowered rows (power + technique chips). */
export function empoweredTechniquePartsSection(
  item: unknown,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
  opts?: { stripOptionSuffix?: boolean | undefined },
): MetadataDetailSection | undefined {
  const chips = deriveEmpoweredTechniquePartChips(item, powerPartsDb, techniquePartsDb, opts);
  return partsProficienciesSection(chips, 'parts');
}
