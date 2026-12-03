import { describe, expect, it } from 'vitest';
import type { TechniquePart } from '@/hooks/codex-types';
import { PART_IDS } from '@/lib/id-constants';
import { buildOfficialTechniqueRows } from '@/lib/library/official-technique-list';
import { POWER_COLUMNS, POWER_COLUMNS_WITH_ENERGY } from './entity-library-sections-columns';
import { powerListFactCells, techniqueListFactCells } from './entity-library-powers-techniques';

const row = {
  energyCost: 4,
  actionType: 'Basic',
  duration: '2 Rounds',
  area: 'Sphere 2',
  damage: '1d8 Ice',
};

function headerFactKeys(columns: ReadonlyArray<{ key: string }>): string[] {
  return columns.map((col) => col.key).filter((key) => key !== 'name');
}

describe('powerListFactCells', () => {
  it('follows stat-block headers Energy, Action, Duration, Area, Damage (86e3jx63e)', () => {
    const cells = powerListFactCells(row, true);
    expect(cells.map((cell) => cell.key)).toEqual(headerFactKeys(POWER_COLUMNS_WITH_ENERGY));
    expect(cells.map((cell) => cell.key)).toEqual([
      'energy',
      'action',
      'duration',
      'area',
      'damage',
    ]);
    expect(cells.find((cell) => cell.key === 'damage')?.value).toBe('1d8 Ice');
    expect(cells.find((cell) => cell.key === 'damage')?.keepOnMobileSummary).toBe(true);
  });

  it('follows the sheet play headers when the energy column is off', () => {
    const cells = powerListFactCells(row, false);
    expect(cells.map((cell) => cell.key)).toEqual(headerFactKeys(POWER_COLUMNS));
    expect(cells.find((cell) => cell.key === 'damage')?.keepOnMobileSummary).toBeUndefined();
  });
});

const noAttackPart: TechniquePart = {
  id: String(PART_IDS.NO_ATTACK),
  name: 'No Attack',
  description: '',
  category: 'Attack',
  base_en: 0,
  base_tp: 0,
};

describe('techniqueListFactCells (entity browse production path)', () => {
  it('shows 1 EN and numeric TP 0 for No Attack official row (no dash fallback)', () => {
    const official = buildOfficialTechniqueRows(
      [
        {
          id: 'no-atk',
          docId: 'no-atk',
          name: 'No Attack Only',
          description: '',
          actionType: 'basic',
          parts: [{ id: PART_IDS.NO_ATTACK, name: 'No Attack' }],
        },
      ],
      [noAttackPart],
    )[0]!;
    const cells = techniqueListFactCells(
      {
        actionType: official.action,
        energyCost: typeof official.energy === 'number' ? official.energy : 0,
        weaponName: official.weapon,
        tp: official.tp,
      },
      false,
    );
    expect(cells.find((c) => c.key === 'energy')?.value).toBe(1);
    expect(cells.find((c) => c.key === 'tp')?.value).toBe(0);
    expect(cells.find((c) => c.key === 'tp')?.value).not.toBe('-');
  });

  it('shows pre-floored energyCost from stat-block rows (floor lives in display-data builder)', () => {
    const cells = techniqueListFactCells(
      { actionType: 'Basic', energyCost: 1, weaponName: '-', tp: 0 },
      false,
    );
    expect(cells.find((c) => c.key === 'energy')?.value).toBe(1);
    const unfloored = techniqueListFactCells(
      { actionType: 'Basic', energyCost: 0, weaponName: '-', tp: 0 },
      false,
    );
    expect(unfloored.find((c) => c.key === 'energy')?.value).toBe(0);
  });
});
