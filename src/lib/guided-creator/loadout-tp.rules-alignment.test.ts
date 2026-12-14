import { describe, expect, it } from 'vitest';
import type { AbilityName } from '@/types';
import type { CoreRulesMap } from '@/types/core-rules';
import { getArchetypeAbilityScore } from '@/lib/game/calculations';
import { calculateArmamentProficiency, calculateTrainingPoints } from '@/lib/game/formulas';
import { getTrainingPointLimit } from '@/lib/proficiencies';
import { computeGuidedLoadoutTpSummary } from '@/lib/guided-creator/loadout-tp';

const progressionRules = {
  PROGRESSION_PLAYER: { baseTrainingPoints: 22, tpPerLevelMultiplier: 2 },
} as Partial<CoreRulesMap>;

const emptyLoadoutDraft = {
  armaments: [],
  equipment: [],
};

function martialDraftAbilities(
  scores: Partial<Record<AbilityName, number>>,
): Record<AbilityName, number> {
  return {
    strength: 0,
    agility: 0,
    vitality: 0,
    acuity: 0,
    intelligence: 0,
    charisma: 0,
    ...scores,
  };
}

describe('guided loadout TP limit matches sheet Proficiencies TP Limit path', () => {
  it('uses archetype martial ability, not highest ability, at level 1', () => {
    const abilities = martialDraftAbilities({ strength: 1, agility: 3 });
    const draft = {
      ...emptyLoadoutDraft,
      abilities,
      mart_abil: 'strength' as const,
      pow_abil: null,
      archetypeType: 'martial' as const,
    };

    const sheetAbility = getArchetypeAbilityScore({
      abilities,
      mart_abil: 'strength',
      archetype: { id: 'warrior', type: 'martial' },
    });
    const sheetLimit = getTrainingPointLimit(1, sheetAbility, progressionRules);
    expect(sheetLimit).toBe(23);

    const summary = computeGuidedLoadoutTpSummary(draft, [], [], [], progressionRules);
    expect(summary.limit).toBe(sheetLimit);
    expect(summary.limit).toBe(23);
  });

  it('locks Warrior / Human level 1 with strength 3 highest at pool 25 and martial prof 2 armament 12', () => {
    const abilities = martialDraftAbilities({
      strength: 3,
      agility: 2,
      vitality: 1,
      acuity: 1,
    });
    const draft = {
      ...emptyLoadoutDraft,
      abilities,
      mart_abil: 'strength' as const,
      pow_abil: null,
      archetypeType: 'martial' as const,
    };

    expect(calculateTrainingPoints(1, 3, progressionRules)).toBe(25);
    expect(computeGuidedLoadoutTpSummary(draft, [], [], [], progressionRules).limit).toBe(25);

    const armamentRules = {
      ARMAMENT_PROFICIENCY: {
        table: [{ martialProf: 2, armamentMax: 12 }],
      },
    } as Partial<CoreRulesMap>;
    expect(calculateArmamentProficiency(2, armamentRules)).toBe(12);
    expect(25).not.toBe(12);
  });
});
