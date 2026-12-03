import { describe, expect, it } from 'vitest';
import type { TechniquePart } from '@/hooks/codex-types';
import { finalizePowerEnergy } from '@/lib/calculators';
import { publishedTechniqueTrainingPoints } from '@/lib/library/published-training-points';

const noAttackPart: TechniquePart = {
  id: '1',
  name: 'No Attack',
  description: '',
  category: 'Attack',
  base_en: 0,
  base_tp: 0,
};

describe('creature loadout EN / TP columns (saved snapshots)', () => {
  it('floors stored power energy 0 through finalizePowerEnergy (loadout grid)', () => {
    const savedEnergy = 0;
    expect(finalizePowerEnergy(savedEnergy ?? 0)).toBe(1);
  });

  it('floors missing technique energy through finalizePowerEnergy (loadout grid)', () => {
    const savedEnergy: number | undefined = undefined;
    expect(finalizePowerEnergy(savedEnergy ?? 0)).toBe(1);
  });
});

describe('creature loadout technique Training Pts column', () => {
  it('shows stored TP when the snapshot has no parts to price (live creature regression)', () => {
    const snapshot = { name: 'Disarm', tp: 2, parts: [] };
    expect(
      publishedTechniqueTrainingPoints(snapshot, [noAttackPart]).tp,
    ).toBe(2);
    expect(publishedTechniqueTrainingPoints(snapshot, [noAttackPart]).priced).toBe(false);
  });

  it('shows 0 TP when unpriced and nothing is stored', () => {
    expect(
      publishedTechniqueTrainingPoints({ name: 'Empty', parts: [] }, [noAttackPart]).tp,
    ).toBe(0);
  });

  it('shows computed TP when priced from parts (not the stale stored total)', () => {
    const additionalDamage = {
      id: '6',
      name: 'Additional Damage',
      description: '',
      category: 'Damage',
      base_en: 1,
      base_tp: 1,
      op_1_tp: 0.5,
      op_1_desc: 'Damage',
    };
    expect(
      publishedTechniqueTrainingPoints(
        {
          name: 'Strike',
          tp: 1,
          parts: [{ id: 6, name: 'Additional Damage', op_1_lvl: 1 }],
        },
        [additionalDamage],
      ).tp,
    ).toBe(2);
  });
});