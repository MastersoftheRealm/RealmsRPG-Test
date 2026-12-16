import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { findByIdOrName, indexByNormalizedIds, normalizeId } from '@/lib/utils/normalize-id';
import type { LibraryPower, LibraryTechnique } from '@/types/library';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import type { ArchetypePathData } from '@/types/archetype';

const ptCopy = GUIDED_CREATOR_COPY.steps.powersTechniques;

export type PowersTechniquesItemKind = 'powers' | 'techniques';

export type GuidedPathLibraryRow = LibraryPower | LibraryTechnique;

export function buildLookup(items: GuidedPathLibraryRow[]): Map<string, GuidedPathLibraryRow> {
  const map = indexByNormalizedIds(items);
  for (const item of items) {
    const nameKey = normalizeId(item.name);
    if (nameKey) map.set(nameKey, item);
  }
  return map;
}

export function resolveLibraryItem(
  id: string,
  lookup: Map<string, GuidedPathLibraryRow>,
): GuidedPathLibraryRow | undefined {
  return lookup.get(normalizeId(id));
}

type PartPayload = {
  id?: string | number | undefined;
  name?: string | undefined;
  part?: { id?: string | number | undefined; name?: string | undefined } | undefined;
};

function itemPartPayloads(item: GuidedPathLibraryRow): PartPayload[] {
  if (!Array.isArray(item.parts)) return [];
  return item.parts as PartPayload[];
}

export function libraryItemHasResolvableParts(
  kind: PowersTechniquesItemKind,
  item: GuidedPathLibraryRow | undefined,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
): boolean {
  if (!item) return false;
  const partsDb = kind === 'techniques' ? techniquePartsDb : powerPartsDb;
  for (const pl of itemPartPayloads(item)) {
    const def = findByIdOrName(partsDb, {
      id: pl.id ?? pl.part?.id,
      name: pl.name ?? pl.part?.name,
    });
    if (!def) return false;
  }
  return true;
}

/**
 * Soft-seed combat picks only when every candidate row and part definition is priced.
 * Returns null when data is still loading or any candidate is unpriced.
 */
export function seedGuidedCombatIds(
  ids: string[],
  kind: PowersTechniquesItemKind,
  lookup: Map<string, GuidedPathLibraryRow>,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
  costOf: (id: string) => number,
  alreadySpent: number,
  limit: number,
): string[] | null {
  for (const id of ids) {
    const row = resolveLibraryItem(id, lookup);
    if (!row) return null;
    if (!libraryItemHasResolvableParts(kind, row, powerPartsDb, techniquePartsDb)) return null;
  }
  return pickAffordableIds(ids, costOf, alreadySpent, limit);
}

export function collectPathCombatOptionIds(
  pathData: ArchetypePathData | undefined,
  kind: PowersTechniquesItemKind,
): string[] {
  const isTechniques = kind === 'techniques';
  const recommended = isTechniques
    ? (pathData?.level1?.techniques ?? [])
    : (pathData?.level1?.powers ?? []);
  const groups =
    pathData?.level1?.guidance_groups?.filter((g) =>
      isTechniques ? g.techniques?.length : g.powers?.length,
    ) ?? [];
  const ids = new Set<string>();
  for (const id of recommended) ids.add(String(id));
  for (const group of groups) {
    const list = isTechniques ? group.techniques : group.powers;
    list?.forEach((id) => ids.add(String(id)));
  }
  return Array.from(ids);
}

function pickAffordableIds(
  ids: string[],
  costOf: (id: string) => number,
  alreadySpent: number,
  limit: number,
): string[] {
  const picked: string[] = [];
  let spent = alreadySpent;
  for (const id of ids) {
    const cost = costOf(id);
    if (spent + cost > limit) continue;
    picked.push(id);
    spent += cost;
  }
  return picked;
}

/**
 * Soft-seed innate picks that fit threshold, fill as much Innate Energy as possible,
 * and stay within the shared Training Points budget.
 */
export function pickInnateFillIds(
  ids: string[],
  energyOf: (id: string) => number | undefined,
  tpOf: (id: string) => number,
  threshold: number,
  energyMax: number,
  tpAlreadySpent: number,
  tpLimit: number,
): string[] {
  const candidates = ids
    .map((id) => ({ id, energy: energyOf(id), tp: tpOf(id) }))
    .filter(
      (row): row is { id: string; energy: number; tp: number } =>
        row.energy != null && row.energy >= 0 && row.energy <= threshold,
    )
    .sort((a, b) => b.energy - a.energy);

  const picked: string[] = [];
  let energySpent = 0;
  let tpSpent = tpAlreadySpent;
  for (const row of candidates) {
    if (energySpent + row.energy > energyMax) continue;
    if (tpSpent + row.tp > tpLimit) continue;
    picked.push(row.id);
    energySpent += row.energy;
    tpSpent += row.tp;
    if (energySpent === energyMax) break;
  }
  return picked;
}

type InnateSelectionWarnReason = 'threshold' | 'energy';

type ApplyInnateSelectionResult = { ok: true; nextIds: string[]; warn?: InnateSelectionWarnReason };

export function innateSelectionWarnMessage(reason: InnateSelectionWarnReason): string {
  if (reason === 'threshold') return ptCopy.innateThresholdBlocked;
  return ptCopy.innateEnergyBlocked;
}

function sumResolvedEnergy(ids: string[], energyOf: (id: string) => number | undefined): number {
  return ids.reduce((sum, id) => {
    const energy = energyOf(id);
    return sum + (energy != null ? energy : 0);
  }, 0);
}

/**
 * Append an innate pick. Over-threshold or over-Innate-Energy totals warn (86e3pbwf7);
 * Training Points no longer block.
 */
export function applyInnateSelection(opts: {
  selectedIds: string[];
  id: string;
  energyOf: (id: string) => number | undefined;
  tpOf: (id: string) => number;
  threshold: number;
  energyMax: number;
  otherTpSpent: number;
  tpLimit: number;
}): ApplyInnateSelectionResult {
  const key = String(opts.id);
  const energy = opts.energyOf(key);
  const nextIds = [...opts.selectedIds, key];

  let warn: InnateSelectionWarnReason | undefined;
  if (energy == null || energy < 0 || energy > opts.threshold) {
    warn = 'threshold';
  } else if (sumResolvedEnergy(nextIds, opts.energyOf) > opts.energyMax) {
    warn = 'energy';
  }

  return warn ? { ok: true, nextIds, warn } : { ok: true, nextIds };
}
