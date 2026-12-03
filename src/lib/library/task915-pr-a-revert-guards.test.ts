/**
 * Locks production TP/EN display paths named in Critic review 1 (#638).
 * Each case fails if the cited line is reverted to master dash/hide behavior.
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { PART_IDS } from '@/lib/id-constants';
import {
  buildOfficialTechniqueRows,
  officialTechniqueDetailSections,
} from './official-technique-list';
import {
  buildPowerTechniqueBudgetDisplay,
  buildSelectableItem,
} from '@/lib/library-selectable-builders';
import {
  powerListFactCells,
  techniqueListFactCells,
} from '@/components/patterns/list/entity-library-powers-techniques';
import {
  mapPowerRows,
  type LibraryEntityRowContext,
} from '@/components/character-sheet/library-entity-rows';
import { buildEmpoweredAdvancedCalculationGroups } from '@/lib/calculators/empowered-energy-breakdown';
import { analyzePowerEnergy } from '@/lib/calculators/power-calc';
import { analyzeTechniqueEnergy } from '@/lib/calculators/technique-energy-breakdown';
import { calculateEmpoweredTechniqueCosts } from '@/lib/calculators/empowered-technique-calc';
const noAttackPart: TechniquePart = {
  id: String(PART_IDS.NO_ATTACK),
  name: 'No Attack',
  description: '',
  category: 'Attack',
  base_en: 0,
  base_tp: 0,
};

const sheetRowCtx: LibraryEntityRowContext = {
  powerPartsDb: [],
  techniquePartsDb: [],
  itemPropertiesDb: [],
  currentEnergy: 20,
  showLibraryEditControls: false,
  rollContext: null,
  hasMissingForEntry: () => false,
  onUsePower: () => {},
};

const quickPowerPart: PowerPart = {
  id: '99',
  name: 'Power Quick or Free Action',
  description: '',
  category: 'Mechanic',
  mechanic: true,
  percentage: true,
  base_en: 1.5,
  base_tp: 0,
};

describe('TASK-915 PR A revert guards (Critic review 1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('officialTechniqueDetailSections passes trainingPoints 0 into GLR (official-technique-list)', async () => {
    const listRowMetadata = await import('@/lib/chip/list-row-metadata');
    const spy = vi.spyOn(listRowMetadata, 'glrSurfaceDetailSections');
    const row = buildOfficialTechniqueRows(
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
    expect(row.tp).toBe(0);
    officialTechniqueDetailSections(row);
    const glrCall = spy.mock.calls.find(([surface]) => surface === 'library-official-technique');
    expect(glrCall?.[1]).toMatchObject({ trainingPoints: 0 });
  });

  it('mapPowerRows passes trainingPoints 0 into sheet GLR (library-entity-rows)', async () => {
    const listRowMetadata = await import('@/lib/chip/list-row-metadata');
    const spy = vi.spyOn(listRowMetadata, 'glrSurfaceDetailSections');
    mapPowerRows(
      [
        {
          id: 'quick-only',
          name: 'Quick Shell',
          actionType: 'quick',
          parts: [{ id: '99', name: 'Power Quick or Free Action' }],
        },
      ],
      { ...sheetRowCtx, powerPartsDb: [quickPowerPart], currentEnergy: 10 },
    );
    const glrCall = spy.mock.calls.find(([surface]) => surface === 'character-sheet-power-play');
    expect(glrCall?.[1]).toMatchObject({ trainingPoints: 0 });
  });

  it('buildPowerTechniqueBudgetDisplay shows 1 EN not dash when budget energy is 0 (library-selectable-builders)', () => {
    const display = buildPowerTechniqueBudgetDisplay('power', undefined, 'missing', [], []);
    expect(display.columns.find((c) => c.key === 'energy')?.value).toBe('1');
    expect(display.columns.find((c) => c.key === 'tp')?.value).toBe('0');
  });

  it('buildSelectableItem columns show Energy 1 and TP 0 for quick shell (library-selectable-builders)', () => {
    const selectable = buildSelectableItem(
      {
        id: 'quick-only',
        name: 'Quick Shell',
        description: '',
        actionType: 'quick',
        parts: [{ id: 99, name: 'Power Quick or Free Action' }],
      },
      'power',
      { powerPartsDb: [quickPowerPart], techniquePartsDb: [], itemPropertiesDb: [] },
    );
    expect(selectable.columns?.find((c) => c.key === 'Energy')?.value).toBe('1');
    const chipNames = (selectable.detailSections ?? [])
      .flatMap((section) => (section.chips ?? []).map((chip) => chip.name))
      .join(' ');
    expect(chipNames).toMatch(/training points\s+0/i);
  });

  it('entity browse technique cells show 1 EN and TP 0 (entity-library-powers-techniques)', () => {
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
    const powerCells = powerListFactCells(
      { actionType: 'Basic', duration: '-', area: '-', damage: '-', energyCost: 1 },
      true,
    );
    expect(powerCells.find((c) => c.key === 'energy')?.value).toBe(1);
  });

  it('empowered breakdown Energy Cost is numeric 1, not dash (empowered-energy-breakdown)', () => {
    const powerPartsDb: PowerPart[] = [];
    const techniquePartsDb = [noAttackPart];
    const costs = calculateEmpoweredTechniqueCosts({
      powerPartsPayload: [],
      techniquePartsPayload: [{ id: PART_IDS.NO_ATTACK, name: 'No Attack' }],
      powerPartsDb,
      techniquePartsDb,
    });
    const groups = buildEmpoweredAdvancedCalculationGroups({
      powerAnalysis: analyzePowerEnergy([], powerPartsDb),
      techniqueAnalysis: analyzeTechniqueEnergy(
        [{ id: PART_IDS.NO_ATTACK, name: 'No Attack' }],
        techniquePartsDb,
      ),
      techniquePercentageMultiplier: costs.techniquePercentageMultiplier,
      energyRaw: costs.energyRaw,
      totalEnergy: costs.totalEnergy,
    });
    const combined = groups.find((g) => g.title === 'Combined Energy');
    const energyCost = combined?.rows.find((r) => r.label === 'Energy Cost');
    expect(energyCost?.value).toBe('1');
    expect(energyCost?.value).not.toBe('—');
  });
});