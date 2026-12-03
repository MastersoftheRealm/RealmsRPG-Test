import { describe, expect, it, vi, afterEach } from 'vitest';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { PART_IDS } from '@/lib/id-constants';
import {
  buildOfficialPowerRows,
  officialPowerDetailSections,
} from './official-power-list';
import { buildOfficialTechniqueRows, officialTechniqueRowColumns } from './official-technique-list';
import { glrSurfaceDetailSections } from '@/lib/chip/list-row-metadata';
import { buildPowersTechniquesL2Items } from '@/lib/guided-creator/powers-techniques-l2';
import { buildEmpoweredPowerSelectableItem } from '@/hooks/add-library-item/build-empowered-selectable-item';
import type { UserTechnique } from '@/hooks/use-user-library';
import { TRAINING_POINTS_COST_LABEL } from '@/lib/detail-option/compact-facts';

const noAttackPart: TechniquePart = {
  id: String(PART_IDS.NO_ATTACK),
  name: 'No Attack',
  description: '',
  category: 'Attack',
  base_en: 0,
  base_tp: 0,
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

describe('TASK-915 PR A cost column display (production paths)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('guided L2 passes trainingPoints 0 into GLR (not undefined)', async () => {
    const listRowMetadata = await import('@/lib/chip/list-row-metadata');
    const spy = vi.spyOn(listRowMetadata, 'glrSurfaceDetailSections');
    buildPowersTechniquesL2Items({
      kind: 'powers',
      mode: 'regular',
      items: [
        {
          id: 'quick-only',
          docId: 'quick-only',
          name: 'Quick Shell',
          description: '',
          actionType: 'quick',
          parts: [{ id: 99, name: 'Power Quick or Free Action' }],
        },
      ],
      powerPartsDb: [quickPowerPart],
      techniquePartsDb: [],
      energyInput: { archetypeAbility: 'intelligence', abilities: { intelligence: 2 }, level: 1 },
    });
    const glrCall = spy.mock.calls.find(([surface]) => surface === 'guided-powers-l3');
    expect(glrCall?.[1]).toMatchObject({ trainingPoints: 0 });
  });
  it('official technique browse TP column shows 0', () => {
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
    expect(row.energy).toBe(1);
    const tpColumn = officialTechniqueRowColumns(row).find(
      (col) => col.key.trim().toLowerCase() === 'tp',
    );
    expect(tpColumn?.value).toBe(0);
  });

  it('official power detail passes trainingPoints 0 into GLR', async () => {
    const listRowMetadata = await import('@/lib/chip/list-row-metadata');
    const spy = vi.spyOn(listRowMetadata, 'glrSurfaceDetailSections');
    const row = buildOfficialPowerRows(
      [
        {
          id: 'quick-only',
          docId: 'quick-only',
          name: 'Quick Shell',
          description: '',
          actionType: 'quick',
          parts: [{ id: 99, name: 'Power Quick or Free Action' }],
        },
      ],
      [quickPowerPart],
    )[0]!;

    expect(row.tp).toBe(0);
    expect(row.energy).toBe(1);
    officialPowerDetailSections(row);
    const glrCall = spy.mock.calls.find(([surface]) => surface === 'library-official-power');
    expect(glrCall?.[1]).toMatchObject({ trainingPoints: 0 });
  });

  it('guided L3 technique selectable exposes computed tpCost 0', () => {
    const l2 = buildPowersTechniquesL2Items({
      kind: 'techniques',
      mode: 'regular',
      items: [
        {
          id: 'no-atk',
          docId: 'no-atk',
          name: 'No Attack Only',
          description: '',
          actionType: 'basic',
          parts: [{ id: PART_IDS.NO_ATTACK, name: 'No Attack' }],
        },
      ],
      powerPartsDb: [],
      techniquePartsDb: [noAttackPart],
      energyInput: { archetypeAbility: 'intelligence', abilities: { intelligence: 2 }, level: 1 },
    })[0]!;
    expect(l2?.totalCost).toBe(0);
    expect(l2?.data).toMatchObject({ tpCost: 0 });
  });

  it('guided powers L2 shows 1 EN / 0 TP for quick shell', () => {
    const l2 = buildPowersTechniquesL2Items({
      kind: 'powers',
      mode: 'regular',
      items: [
        {
          id: 'quick-only',
          docId: 'quick-only',
          name: 'Quick Shell',
          description: '',
          actionType: 'quick',
          parts: [{ id: 99, name: 'Power Quick or Free Action' }],
        },
      ],
      powerPartsDb: [quickPowerPart],
      techniquePartsDb: [],
      energyInput: { archetypeAbility: 'intelligence', abilities: { intelligence: 2 }, level: 1 },
    })[0]!;
    expect(l2?.totalCost).toBe(0);
    expect(l2?.data).toMatchObject({ tpCost: 0, energy: 1 });
  });

  it('empowered selectable item detail shows Training Points 0', () => {
    const item = {
      id: 'emp',
      name: 'Empowered No Attack',
      description: '',
      actionType: 'basic',
      parts: [{ id: PART_IDS.NO_ATTACK, name: 'No Attack' }],
      power: { parts: [] },
      technique: { parts: [{ id: PART_IDS.NO_ATTACK, name: 'No Attack' }] },
    } as unknown as UserTechnique;

    const selectable = buildEmpoweredPowerSelectableItem(item, {
      powerPartsDb: [],
      techniquePartsDb: [noAttackPart],
    });
    const chips = (selectable.detailSections ?? [])
      .flatMap((s) => (s.chips ?? []).map((c) => c.name))
      .join(' ');
    expect(chips).toMatch(/training points\s+0/i);
    expect(selectable.columns?.find((c) => c.key === 'Energy')?.value).toBe('1');
  });

  it('sheet GLR surface shows Training Points 0 from computed tp only', () => {
    const sheetFacts = glrSurfaceDetailSections('character-sheet-technique-play', {
      trainingPoints: 0,
    });
    const names = sheetFacts.flatMap((s) => (s.chips ?? []).map((c) => c.name));
    expect(names.some((n) => n.includes(TRAINING_POINTS_COST_LABEL) && n.includes('0'))).toBe(true);
  });
});