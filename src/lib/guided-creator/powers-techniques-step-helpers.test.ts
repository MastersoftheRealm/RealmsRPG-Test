import { describe, expect, it } from 'vitest';
import {
  applyInnateSelection,
  buildLookup,
  innateSelectionWarnMessage,
  pickInnateFillIds,
  resolveLibraryItem,
  seedGuidedCombatIds,
} from '@/lib/guided-creator/powers-techniques-step-helpers';
import type { LibraryPower, LibraryTechnique } from '@/types/library';
import type { TechniquePart } from '@/hooks/codex-types';

describe('seedGuidedCombatIds', () => {
  const techniquePart: TechniquePart = {
    id: '9001',
    name: 'Strike Part',
    description: '',
    category: 'martial',
    base_tp: 5,
    op_1_tp: 0,
    op_2_tp: 0,
    op_3_tp: 0,
    base_en: 0,
    op_1_en: 0,
    op_2_en: 0,
    op_3_en: 0,
    percentage: false,
  };

  function technique(id: string, tpPart: TechniquePart): LibraryTechnique {
    return {
      id,
      docId: id,
      name: id,
      parts: [{ id: Number(tpPart.id), name: tpPart.name, op_1_lvl: 0 }],
    };
  }

  it('returns null when a candidate part definition is missing', () => {
    const lookup = buildLookup([technique('a', techniquePart)]);
    expect(
      seedGuidedCombatIds(
        ['a', 'missing-row'],
        'techniques',
        lookup,
        [],
        [techniquePart],
        () => 5,
        0,
        25,
      ),
    ).toBeNull();
    expect(
      seedGuidedCombatIds(
        ['a', 'b'],
        'techniques',
        buildLookup([technique('a', techniquePart), technique('b', techniquePart)]),
        [],
        [],
        () => 5,
        0,
        25,
      ),
    ).toBeNull();
  });

  it('picks priced candidates in order when the budget allows', () => {
    const part3: TechniquePart = { ...techniquePart, id: '9002', base_tp: 3 };
    const part4: TechniquePart = { ...techniquePart, id: '9003', base_tp: 4 };
    const lookup = buildLookup([
      technique('five', techniquePart),
      technique('three', part3),
      technique('four', part4),
    ]);
    const costOf = (id: string) => ({ five: 5, three: 3, four: 4 })[id] ?? 0;
    expect(
      seedGuidedCombatIds(
        ['five', 'three', 'four'],
        'techniques',
        lookup,
        [],
        [techniquePart, part3, part4],
        costOf,
        0,
        25,
      ),
    ).toEqual(['five', 'three', 'four']);
  });

  it('returns empty when the running total already equals the limit', () => {
    const lookup = buildLookup([technique('five', techniquePart)]);
    expect(
      seedGuidedCombatIds(['five'], 'techniques', lookup, [], [techniquePart], () => 5, 25, 25),
    ).toEqual([]);
  });

  it('picks ids in order while staying within the budget', () => {
    const costOf = (id: string) => Number(id.replace('item-', ''));
    const power = (id: string): LibraryPower => ({
      id,
      docId: id,
      name: id,
      parts: [],
    });
    const lookup = buildLookup(['item-3', 'item-2', 'item-5'].map(power));
    expect(
      seedGuidedCombatIds(['item-3', 'item-2', 'item-5'], 'powers', lookup, [], [], costOf, 0, 10),
    ).toEqual(['item-3', 'item-2', 'item-5']);
  });
});

describe('pickInnateFillIds', () => {
  const energyOf = (id: string) => {
    const map: Record<string, number | undefined> = {
      high: 4,
      mid: 2,
      low: 1,
      over: 5,
      unknown: undefined,
      negative: -1,
    };
    return map[id];
  };
  const tpOf = (id: string) => (id === 'high' ? 3 : 1);

  it('prefers higher energy within threshold and fills toward energyMax', () => {
    expect(pickInnateFillIds(['low', 'mid', 'high'], energyOf, tpOf, 4, 5, 0, 10)).toEqual([
      'high',
      'low',
    ]);
  });

  it('stops when innate energy is fully allocated', () => {
    expect(pickInnateFillIds(['mid', 'low', 'high'], energyOf, tpOf, 4, 4, 0, 10)).toEqual([
      'high',
    ]);
  });

  it('skips candidates above threshold or with unknown energy', () => {
    expect(pickInnateFillIds(['over', 'unknown', 'low'], energyOf, tpOf, 4, 5, 0, 10)).toEqual([
      'low',
    ]);
  });

  it('skips negative energy values', () => {
    expect(pickInnateFillIds(['negative', 'low'], energyOf, tpOf, 4, 5, 0, 10)).toEqual(['low']);
  });

  it('respects shared Training Points budget', () => {
    expect(pickInnateFillIds(['mid', 'low'], energyOf, tpOf, 4, 5, 9, 10)).toEqual(['mid']);
    expect(pickInnateFillIds(['high', 'low'], energyOf, tpOf, 4, 5, 9, 10)).toEqual(['low']);
  });

  it('returns empty when no candidate fits energy or TP constraints', () => {
    expect(pickInnateFillIds(['high', 'mid'], energyOf, tpOf, 4, 1, 0, 10)).toEqual([]);
    expect(pickInnateFillIds(['low'], energyOf, tpOf, 4, 5, 10, 10)).toEqual([]);
  });
});

describe('applyInnateSelection', () => {
  const energyOf = (id: string): number | undefined => {
    const map: Record<string, number | undefined> = {
      a4: 4,
      b2: 2,
      c3: 3,
      d5: 5,
      e1: 1,
      f2: 2,
      over: 7,
      unknown: undefined,
      negative: -1,
    };
    return map[id];
  };
  const tpOf = (id: string) => (id === 'd5' ? 4 : 1);

  const base = {
    energyOf,
    tpOf,
    threshold: 6,
    energyMax: 6,
    otherTpSpent: 0,
    tpLimit: 10,
  };

  it('appends when the pick fits remaining Innate Energy', () => {
    expect(applyInnateSelection({ ...base, selectedIds: ['b2'], id: 'c3' })).toEqual({
      ok: true,
      nextIds: ['b2', 'c3'],
    });
  });

  it('keeps earlier picks when the new pick exceeds Innate Energy (warn)', () => {
    expect(applyInnateSelection({ ...base, selectedIds: ['a4', 'b2'], id: 'f2' })).toEqual({
      ok: true,
      nextIds: ['a4', 'b2', 'f2'],
      warn: 'energy',
    });
  });

  it('appends over-cap picks without dropping prior selections', () => {
    expect(applyInnateSelection({ ...base, selectedIds: ['a4', 'b2'], id: 'd5' })).toEqual({
      ok: true,
      nextIds: ['a4', 'b2', 'd5'],
      warn: 'energy',
    });
  });

  it('warns on over-threshold picks but still appends', () => {
    expect(applyInnateSelection({ ...base, selectedIds: ['b2'], id: 'over' })).toEqual({
      ok: true,
      nextIds: ['b2', 'over'],
      warn: 'threshold',
    });
  });

  it('warns on unknown or negative energy as threshold-ineligible', () => {
    expect(applyInnateSelection({ ...base, selectedIds: [], id: 'unknown' })).toEqual({
      ok: true,
      nextIds: ['unknown'],
      warn: 'threshold',
    });
    expect(applyInnateSelection({ ...base, selectedIds: [], id: 'negative' })).toEqual({
      ok: true,
      nextIds: ['negative'],
      warn: 'threshold',
    });
  });

  it('warns when a pick alone exceeds Innate Energy max', () => {
    expect(
      applyInnateSelection({
        ...base,
        energyMax: 4,
        threshold: 6,
        selectedIds: [],
        id: 'd5',
      }),
    ).toEqual({ ok: true, nextIds: ['d5'], warn: 'energy' });
  });

  it('still adds when Training Points would be exceeded', () => {
    expect(
      applyInnateSelection({
        ...base,
        selectedIds: ['a4', 'b2'],
        id: 'e1',
        otherTpSpent: 9,
        tpLimit: 10,
      }),
    ).toMatchObject({ ok: true, nextIds: ['a4', 'b2', 'e1'] });
  });
});

describe('buildLookup / resolveLibraryItem', () => {
  const spark = {
    id: 'p1',
    docId: 'spark-doc',
    name: 'Spark Bolt',
    parts: [],
  } as LibraryPower;

  it('resolves by id, docId, and name (case-insensitive)', () => {
    const lookup = buildLookup([spark]);
    expect(resolveLibraryItem('p1', lookup)?.name).toBe('Spark Bolt');
    expect(resolveLibraryItem('spark-doc', lookup)?.name).toBe('Spark Bolt');
    expect(resolveLibraryItem('Spark Bolt', lookup)?.name).toBe('Spark Bolt');
    expect(resolveLibraryItem('SPARK-DOC', lookup)?.name).toBe('Spark Bolt');
  });
});

describe('innateSelectionWarnMessage', () => {
  it('maps warn reasons onto powersTechniques copy', () => {
    expect(innateSelectionWarnMessage('threshold')).toBe(
      'That power exceeds your Innate Threshold.',
    );
    expect(innateSelectionWarnMessage('energy')).toBe(
      'Not enough Innate Energy remaining for that choice.',
    );
  });
});
