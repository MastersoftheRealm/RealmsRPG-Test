import { describe, expect, it } from 'vitest';
import { calculateEvasion, calculateScoreFromBonus } from './calculations';
import { ENCOUNTER_DEFAULTS } from './encounter-defaults';
import { ACTION_POINT_DEFAULTS, COMBAT_DEFAULTS } from './constants';
import { creaturePointsForPlayerFeat } from './creature-feat-cost';
import { halfRecoveryQuarters } from './recovery-quarters';
import { calculateTerminal } from './calculations';

describe('score helpers keep the previous 10 + bonus display when rules are omitted', () => {
  it('calculateScoreFromBonus and calculateEvasion use base 10', () => {
    expect(calculateScoreFromBonus(0)).toBe(10);
    expect(calculateScoreFromBonus(3)).toBe(13);
    expect(calculateEvasion(2)).toBe(12);
    expect(COMBAT_DEFAULTS.BASE_SCORE).toBe(10);
    expect(COMBAT_DEFAULTS.BASE_EVASION).toBe(10);
  });
});

describe('encounter and recovery defaults', () => {
  it('placeholder vitals match the previous literals', () => {
    expect(ENCOUNTER_DEFAULTS.MAX_HEALTH).toBe(20);
    expect(ENCOUNTER_DEFAULTS.MAX_ENERGY).toBe(10);
    expect(ENCOUNTER_DEFAULTS.EVASION).toBe(10);
    expect(ACTION_POINT_DEFAULTS.PER_ROUND).toBe(4);
    expect(COMBAT_DEFAULTS.BASE_SPEED).toBe(6);
  });

  it('moved helpers match the previous inline formulas', () => {
    expect(calculateTerminal(20)).toBe(Math.ceil(20 / 4));
    expect(calculateTerminal(18)).toBe(Math.ceil(18 / 4));
    expect(halfRecoveryQuarters(4)).toBe(Math.floor(4 / 2));
    expect(creaturePointsForPlayerFeat({ char_feat: true, feat_lvl: 3 })).toBe(0.5 * 3);
    expect(creaturePointsForPlayerFeat({ char_feat: false, feat_lvl: 3 })).toBe(3);
  });
});
