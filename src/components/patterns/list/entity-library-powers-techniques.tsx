'use client';

import type { ReactNode } from 'react';
import { finalizePowerEnergy } from '@/lib/calculators';
import type { ColumnValue } from '@/components/patterns/list/grid-list-row-types';
import { ListHeader } from '@/components/patterns/list/list-header';
import { SectionHeader } from '@/components/patterns/chrome/section-header';
import {
  POWER_COLUMNS,
  POWER_GRID,
  POWER_COLUMNS_WITH_ENERGY,
  POWER_GRID_WITH_ENERGY,
  TECHNIQUE_COLUMNS,
  TECHNIQUE_GRID,
  CHARACTER_SHEET_TECHNIQUE_COLUMNS,
  CHARACTER_SHEET_TECHNIQUE_GRID,
} from './entity-library-sections-columns';
import {
  renderInteractiveGridRows,
  useEntityListSectionCollapse,
} from './entity-library-sections-rows';
import type {
  EntityListControls,
  EntityPowerRow,
  EntityTechniqueRow,
} from './entity-library-sections-types';

function damageCellValue(damage: EntityPowerRow['damage']): string {
  if (typeof damage === 'string' || damage == null) return damage ?? '-';
  return String(damage);
}

/** Fact cells in header order. Select density (stat block) is Energy, Action, Duration, Area, Damage. */
export function powerListFactCells(
  row: Pick<EntityPowerRow, 'energyCost' | 'actionType' | 'duration' | 'area' | 'damage'>,
  includeEnergyColumn: boolean,
): ColumnValue[] {
  const headers = (includeEnergyColumn ? POWER_COLUMNS_WITH_ENERGY : POWER_COLUMNS).filter(
    (col) => col.key !== 'name',
  );
  const values: Record<string, string | number> = {
    energy: finalizePowerEnergy(row.energyCost ?? 0),
    action: row.actionType ?? '-',
    duration: row.duration ?? '-',
    area: row.area ?? '-',
    damage: damageCellValue(row.damage),
  };
  return headers.map((col) => ({
    key: col.key,
    value: values[col.key] ?? '-',
    align: 'center' as const,
    // Stat-block order puts Damage fifth. Only that list keeps it on the mobile summary.
    ...(includeEnergyColumn && col.key === 'damage' ? { keepOnMobileSummary: true } : {}),
  }));
}

export function PowersListSection({
  title = 'Powers',
  titleAddon,
  items,
  showListHeader = true,
  compactRows = true,
  /**
   * When true, show a static Energy column (browse/stat-block).
   * Character sheet play lists must leave this false — energy cost is the row `rightSlot` spend button only.
   */
  includeEnergyColumn = false,
  showTitle = true,
  sortState,
  onSort,
  rowChrome,
  onAdd,
  addLabel,
  emptyMessage = 'No powers',
  collapsible,
  headingLevel,
}: {
  title?: string | undefined;
  /** Optional content beside the section title (e.g. InfoTippy). */
  titleAddon?: ReactNode | undefined;
  items: EntityPowerRow[];
  showListHeader?: boolean | undefined;
  compactRows?: boolean | undefined;
  includeEnergyColumn?: boolean | undefined;
  /** When false, omit the internal SectionHeader title (for callers that provide their own header) */
  showTitle?: boolean | undefined;
} & EntityListControls) {
  const hasAny = items.length > 0;
  const {
    isContentVisible,
    onAdd: onAddWrapped,
    headerCollapseProps,
  } = useEntityListSectionCollapse(collapsible, items.length, onAdd, title);
  const cols = includeEnergyColumn ? POWER_COLUMNS_WITH_ENERGY : POWER_COLUMNS;
  const grid = includeEnergyColumn ? POWER_GRID_WITH_ENERGY : POWER_GRID;
  return (
    <div>
      {showTitle && (
        <SectionHeader
          title={title}
          titleAddon={titleAddon}
          size="lg"
          headingLevel={headingLevel}
          onAdd={onAddWrapped}
          addLabel={addLabel}
          {...headerCollapseProps}
        />
      )}
      {isContentVisible && (
        <>
          {showListHeader && hasAny && (
            <ListHeader
              columns={cols}
              gridColumns={grid}
              sortState={sortState}
              onSort={onSort}
              rowChrome={rowChrome}
              hasThumbnailColumn
            />
          )}
          {hasAny ? (
            <div className="space-y-1">
              {renderInteractiveGridRows(
                items,
                grid,
                (power) => powerListFactCells(power as EntityPowerRow, includeEnergyColumn),
                compactRows,
              )}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-text-muted italic">{emptyMessage}</p>
          )}
        </>
      )}
    </div>
  );
}

export function TechniquesListSection({
  title = 'Techniques',
  items,
  showListHeader = true,
  compactRows = true,
  showTitle = true,
  /**
   * Character-sheet play mode: Action + Attack columns (no Energy or TP columns).
   * Energy cost must live only on the row `rightSlot` spend button.
   * Omit (false) for browse/stat-block lists that show a static Energy column and have no spend button.
   * Do not combine browse Energy columns with spend `rightSlot` — that recreates the duplicate UX.
   */
  includeActionColumn = false,
  sortState,
  onSort,
  rowChrome,
  onAdd,
  addLabel,
  emptyMessage = 'No techniques',
  collapsible,
  headingLevel,
}: {
  title?: string | undefined;
  items: EntityTechniqueRow[];
  showListHeader?: boolean | undefined;
  compactRows?: boolean | undefined;
  showTitle?: boolean | undefined;
  includeActionColumn?: boolean | undefined;
} & EntityListControls) {
  const hasAny = items.length > 0;
  const {
    isContentVisible,
    onAdd: onAddWrapped,
    headerCollapseProps,
  } = useEntityListSectionCollapse(collapsible, items.length, onAdd, title);
  const cols = includeActionColumn ? CHARACTER_SHEET_TECHNIQUE_COLUMNS : TECHNIQUE_COLUMNS;
  const grid = includeActionColumn ? CHARACTER_SHEET_TECHNIQUE_GRID : TECHNIQUE_GRID;
  return (
    <div>
      {showTitle && (
        <SectionHeader
          title={title}
          size="lg"
          headingLevel={headingLevel}
          onAdd={onAddWrapped}
          addLabel={addLabel}
          {...headerCollapseProps}
        />
      )}
      {isContentVisible && (
        <>
          {showListHeader && hasAny && (
            <ListHeader
              columns={cols}
              gridColumns={grid}
              sortState={sortState}
              onSort={onSort}
              rowChrome={rowChrome}
              hasThumbnailColumn
            />
          )}
          {hasAny ? (
            <div className="space-y-1">
              {renderInteractiveGridRows(
                items,
                grid,
                (tech) => {
                  const row = tech as EntityTechniqueRow;
                  // Character sheet (includeActionColumn): energy is rightSlot only — no Energy column.
                  if (includeActionColumn) {
                    return [
                      { key: 'action', value: row.actionType ?? '-', align: 'center' as const },
                      { key: 'weapon', value: row.weaponName ?? '-', align: 'center' as const },
                    ];
                  }
                  return [
                    { key: 'action', value: row.actionType ?? '-', align: 'center' as const },
                    {
                      key: 'energy',
                      value: finalizePowerEnergy(row.energyCost ?? 0),
                      align: 'center' as const,
                    },
                    { key: 'weapon', value: row.weaponName ?? '-', align: 'center' as const },
                    { key: 'tp', value: row.tp, align: 'center' as const },
                  ];
                },
                compactRows,
              )}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-text-muted italic">{emptyMessage}</p>
          )}
        </>
      )}
    </div>
  );
}
