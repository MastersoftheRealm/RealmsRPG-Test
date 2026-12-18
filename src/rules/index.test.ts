import { describe, expect, it } from 'vitest';
import { DEFAULT_ABILITIES, DEFAULT_DEFENSE_SKILLS } from '@/types';
import type { Character, CharacterArchetype } from '@/types';
import type { CoreRulesMap } from '@/types/core-rules';
import {
  applyPathProficiencyForLevel,
  calculateDefenses,
  calculateItemCosts,
  calculateMaxEnergy,
  calculateMaxHealth,
  calculatePowerCosts,
  calculateTechniqueCosts,
  findCharacterLegalityViolations,
  PLAYER_CONSTANTS,
} from '@/rules';

const INLINE_CORE_RULES = {
  COMBAT: { baseDefense: 12 },
  PROGRESSION_PLAYER: { baseHealth: 12 },
} as Partial<CoreRulesMap>;

describe('@/rules canonical barrel (B1a)', () => {
  it('calculateMaxHealth / calculateMaxEnergy match code defaults with inline rules', () => {
    expect(
      calculateMaxHealth(
        10,
        2,
        5,
        undefined,
        { ...DEFAULT_ABILITIES, vitality: 2 },
        INLINE_CORE_RULES,
      ),
    ).toBe(12 + 2 * 5 + 10);
    expect(calculateMaxEnergy(4, 'strength', { ...DEFAULT_ABILITIES, strength: 3 }, 2)).toBe(
      4 + 3 * 2,
    );
    expect(PLAYER_CONSTANTS.BASE_HEALTH).toBe(12);
  });

  it('calculateDefenses honors COMBAT.baseDefense from CoreRulesMap', () => {
    const { defenseScores } = calculateDefenses(
      DEFAULT_ABILITIES,
      DEFAULT_DEFENSE_SKILLS,
      INLINE_CORE_RULES,
    );
    expect(defenseScores.might).toBe(12 + (DEFAULT_ABILITIES.strength ?? 0));
  });

  it('calculatePowerCosts, calculateTechniqueCosts, and calculateItemCosts accept empty inputs', () => {
    expect(calculatePowerCosts([], []).totalEnergy).toBe(1);
    expect(calculateTechniqueCosts([], []).totalEnergy).toBe(1);
    expect(calculateItemCosts([], []).totalTP).toBe(0);
  });

  it('findCharacterLegalityViolations accepts a minimal legal level-1 build', () => {
    const result = findCharacterLegalityViolations(
      {
        level: 1,
        abilities: {
          strength: 2,
          vitality: 2,
          agility: 1,
          acuity: 1,
          intelligence: 1,
          charisma: 0,
        },
        skills: [
          { id: '1', skill_val: 0, prof: true },
          { id: '2', skill_val: 0, prof: true },
          { id: '3', skill_val: 0, prof: true },
        ],
        defenseVals: { ...DEFAULT_DEFENSE_SKILLS },
        archetype: { id: 'a1', type: 'power' },
        archetypeFeats: [{ id: 'f1', name: 'Feat One' }],
        feats: [{ id: 'c1', name: 'Character Feat' }],
        healthPoints: 10,
        energyPoints: 8,
      },
      'loaded',
      INLINE_CORE_RULES,
    );
    expect(result.warnings).toEqual([]);
    expect(result.uncomputable).toEqual([]);
  });

  it('applyPathProficiencyForLevel leaves higher prof unchanged', () => {
    const character = {
      level: 5,
      mart_prof: 4,
      pow_prof: 0,
      archetypePathId: 'path',
    } as Character;

    expect(
      applyPathProficiencyForLevel(character, 5, {
        id: 'path',
        type: 'martial',
        martial_prof_level5: 2,
      } as CharacterArchetype),
    ).toBeNull();
  });
});
