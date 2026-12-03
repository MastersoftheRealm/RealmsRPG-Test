/**
 * Shared official technique list helpers (Library Realms tab + Admin public library).
 */

import type { ChipData } from '@/components/patterns';
import type { ColumnValue } from '@/components/patterns/list/grid-list-row';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import {
  resolveEmpoweredTechniqueDisplayEnergy,
  resolveEmpoweredTechniqueDisplayTrainingPoints,
} from '@/lib/calculators';
import type { LibraryTechnique } from '@/types/library';
import { parseCatalogListing } from '@/lib/library/catalog-listing';
import { formatEnergyStat } from '@/lib/calculators/power-calc';
import { deriveTechniqueDisplay, formatTechniqueDamage } from '@/lib/calculators/technique-calc';
import { libraryItemToTechniqueDocument } from '@/lib/library-selectable-builders';
import { partChipsFromDisplay } from '@/lib/chip/part-chips-from-display';
import {
  derivePartCategories,
  formatPartCategoriesColumn,
} from '@/lib/library/power-technique-categories';
import { glrColumnKeyFor } from '@/lib/glr';
import { officialEntityBrowseChrome } from '@/lib/glr';
import {
  glrSurfaceDetailSections,
  mergeDetailSections,
  metadataDetailSection,
  partsProficienciesSection,
} from '@/lib/chip/list-row-metadata';
import { targetsFactChip } from '@/lib/detail-option/compact-facts';

const {
  chrome: officialTechniqueChrome,
  grid: OFFICIAL_TECHNIQUE_GRID,
  headers: OFFICIAL_TECHNIQUE_HEADER_COLUMNS,
} = officialEntityBrowseChrome('technique');

/** Data columns only — edit/delete/add use ListHeader `rowChrome`. */
export { OFFICIAL_TECHNIQUE_GRID, OFFICIAL_TECHNIQUE_HEADER_COLUMNS };

export interface OfficialTechniqueRow {
  id: string;
  raw: LibraryTechnique;
  name: string;
  description: string;
  categories: string[];
  category: string;
  energy: string | number | undefined;
  tp: number;
  action: string | undefined;
  actionTypeRaw: string | undefined;
  isReaction: boolean;
  weapon: string;
  damage: string;
  parts: ChipData[];
  partIds: string[];
  partNames: string[];
  catalogListing?: LibraryTechnique['catalogListing'];
}

export function buildOfficialTechniqueRows(
  items: LibraryTechnique[],
  partsDb: TechniquePart[],
  mode?: 'standard',
): OfficialTechniqueRow[];
export function buildOfficialTechniqueRows(
  items: LibraryTechnique[],
  partsDb: TechniquePart[],
  mode: 'empowered',
  powerPartsDb: PowerPart[],
): OfficialTechniqueRow[];
export function buildOfficialTechniqueRows(
  items: LibraryTechnique[],
  partsDb: TechniquePart[],
  mode: 'standard' | 'empowered' = 'standard',
  powerPartsDb?: PowerPart[],
): OfficialTechniqueRow[] {
  return items.map((t) => {
    const empowered = mode === 'empowered';
    const empoweredPowerDb = empowered ? (powerPartsDb ?? []) : [];
    const doc = libraryItemToTechniqueDocument(t);
    const savedParts = doc.parts ?? [];
    const display = deriveTechniqueDisplay(doc, partsDb);
    const empoweredEnergyDisplay = empowered
      ? resolveEmpoweredTechniqueDisplayEnergy(t, empoweredPowerDb, partsDb)
      : undefined;
    const empoweredTpDisplay = empowered
      ? resolveEmpoweredTechniqueDisplayTrainingPoints(t, empoweredPowerDb, partsDb)
      : undefined;
    const damageStr = formatTechniqueDamage(doc.damage);
    const parts = empowered
      ? []
      : partChipsFromDisplay(display.partChips, { stripOptionSuffix: true });
    const categories = empowered ? [] : derivePartCategories(savedParts, partsDb);
    return {
      id: String(t.id ?? t.docId ?? ''),
      raw: t,
      name: display.name,
      description: display.description,
      categories,
      category: formatPartCategoriesColumn(categories),
      energy: empowered ? empoweredEnergyDisplay : display.energy,
      tp: empowered ? (empoweredTpDisplay ?? 0) : display.tp,
      action: display.actionType,
      actionTypeRaw: t.actionType ?? display.actionType,
      isReaction: t.isReaction === true,
      weapon: display.weaponName || '-',
      damage: damageStr,
      parts,
      partIds: savedParts.map((part) => (part.id != null ? String(part.id) : '')).filter(Boolean),
      partNames: savedParts
        .map((part) => (part.name != null ? String(part.name) : ''))
        .filter(Boolean),
      catalogListing: parseCatalogListing(t.catalogListing),
    };
  });
}

export function officialTechniqueDetailSections(row: OfficialTechniqueRow) {
  const parts = partsProficienciesSection(row.parts, 'technique');
  const targets = metadataDetailSection(
    [targetsFactChip(row.raw.targetedDefenses)].filter(Boolean) as ChipData[],
  );
  return mergeDetailSections(
    glrSurfaceDetailSections(
      'library-official-technique',
      {
        category: row.category && row.category !== '—' ? row.category : undefined,
        damage: row.damage && row.damage !== '-' ? row.damage : undefined,
        trainingPoints: row.tp > 0 ? row.tp : undefined,
      },
      parts ? [parts] : undefined,
    ),
    targets,
  );
}

/** Dense browse columns — same keys as `OFFICIAL_TECHNIQUE_HEADER_COLUMNS` (Library + Guided L2/L3). */
export function officialTechniqueRowColumns(row: OfficialTechniqueRow): ColumnValue[] {
  const values: Record<string, string | number> = {
    category: row.category || '-',
    energy: formatEnergyStat(typeof row.energy === 'number' ? row.energy : 0),
    tp: row.tp,
    action: row.action || '-',
    weapon: row.weapon || '-',
    damage: row.damage || '-',
  };
  return officialTechniqueChrome.layout.columnFacts.map((id) => {
    const key = glrColumnKeyFor(id, 'technique', 'browse');
    return {
      key,
      value: values[key] ?? '-',
      highlight: id === 'energy' ? true : undefined,
      align: 'center' as const,
    };
  });
}
