/**
 * Critic review 2 guard tests (#638) — floors reachable only through cited production paths.
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import type { TechniquePart } from '@/hooks/codex-types';
import { PART_IDS } from '@/lib/id-constants';
import { resolvePowerComposition } from '@/lib/calculators/power-composition';
import { buildPowersTechniquesL2Items } from '@/lib/guided-creator/powers-techniques-l2';

const noAttackPart: TechniquePart = {
  id: String(PART_IDS.NO_ATTACK),
  name: 'No Attack',
  description: '',
  category: 'Attack',
  base_en: 0,
  base_tp: 0,
};

const partsDb = [
  {
    id: '900',
    name: 'Immobile',
    description: '',
    category: 'Attack',
    base_en: 2,
    base_tp: 0,
  },
  {
    id: '901',
    name: 'Slow',
    description: '',
    category: 'Mechanic',
    base_en: 1,
    base_tp: 0,
  },
  {
    id: '902',
    name: 'Blinded',
    description: '',
    category: 'Attack',
    base_en: 2,
    base_tp: 0,
  },
] as const;

describe('TASK-915 PR638 Critic review 2 guards', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('guided technique L3 passes trainingPoints 0 into GLR (powers-techniques-l2.ts)', async () => {
    const listRowMetadata = await import('@/lib/chip/list-row-metadata');
    const spy = vi.spyOn(listRowMetadata, 'glrSurfaceDetailSections');
    buildPowersTechniquesL2Items({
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
    });
    const glrCall = spy.mock.calls.find(([surface]) => surface === 'guided-techniques-l3');
    expect(glrCall?.[1]?.trainingPoints).toBe(0);
  });

  it('Choice variant EN floors empty tab at 1 (power-composition.ts)', () => {
    const res = resolvePowerComposition(
      {
        name: 'Choice Shell',
        actionType: 'basic',
        composition: {
          structure: 'choice',
          variants: [{ id: 'empty', label: 'Empty tab' }],
        },
      },
      [...partsDb],
    )!;
    const empty = res.variants.find((v) => v.id === 'empty')!;
    expect(empty.energy).toBe(1);
  });

  it('energyBeforeReverse is 1 when reverse chassis raw is <= 0 (power-composition.ts)', () => {
    const res = resolvePowerComposition(
      {
        name: 'Reverse shell',
        actionType: 'basic',
        parts: [],
        composition: {
          structure: 'none',
          variants: [],
          reverse: {
            parts: [
              { id: 902, name: 'Blinded' },
              { id: 900, name: 'Immobile' },
            ],
          },
        },
      },
      [...partsDb],
    )!;
    expect(res.structureEnergy).toBe(0);
    expect(res.energyBeforeReverse).toBe(1);
    expect(res.energy).toBe(1);
  });
});