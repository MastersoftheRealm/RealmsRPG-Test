/**
 * Worked Standard of Creation (SoC) v1 fixtures (RBA, Dec 2026) — PR B1b / ClickUp 1dfe8wf68ek.
 * Pure `src/rules` assertions; Codex rows from `src/rules/__fixtures__/` only.
 */
import { describe, expect, it } from 'vitest';
import type { Abilities, AbilityName, ArchetypeCategory } from '@/types';
import { ABILITY_ORDER, DEFAULT_ABILITIES, DEFAULT_DEFENSE_SKILLS } from '@/types';
import type { CoreRulesMap } from '@/types/core-rules';
import { PROPERTY_IDS, PART_IDS } from '@/lib/id-constants';
import { snapshotParts } from '@/rules/__fixtures__/power-composition.fixture';
import {
  calculateMaxHealth,
  calculateMaxEnergyForArchetype,
  calculateDefenses,
  calculateBonuses,
} from '@/rules/calculations';
import * as rulesBarrel from '@/rules';
import {
  calculateAbilityPoints,
  calculateAbilityScoreCost,
  calculateArchetypeProgression,
  calculateArmamentProficiency,
  calculateCreatureCurrency,
  calculateCreatureFeatPoints,
  calculateCreatureTrainingPoints,
  calculateHealthEnergyPool,
  calculateMaxArchetypeFeats,
  calculateMaxCharacterFeats,
  calculateProficiency,
  calculateSkillPointsForEntity,
  calculateSkillBonusWithProficiency,
  calculateSubSkillBonusWithProficiency,
  calculateTrainingPoints,
  canIncreaseAbility,
  unproficientBonus,
} from '@/rules/formulas';
import { getCreatureAbilityBounds } from '@/rules/creature-ability-bounds';
import { findCharacterLegalityViolations } from '@/rules/character-legality';
import {
  canIncreaseDefense,
  calculateSimpleSkillPointsSpent,
  DEFAULT_SKILL_ALLOCATION_RULES,
  getTotalSkillPoints,
} from '@/rules/skill-allocation';
import { CHARACTER_STARTING_CURRENCY, COMBAT_DEFAULTS } from '@/rules/constants';
import {
  availableUnarmedProwessLevels,
  computeUnarmedProwessTpCost,
} from '@/rules/unarmed-prowess';
import { calculatePowerCosts } from '@/rules/power-calc';
import { calculateTechniqueCosts } from '@/rules/technique-calc';
import { computePartTrainingPoints } from '@/rules/part-training-points';
import {
  calculateCurrencyCostAndRarity,
  calculateItemCosts,
  type ItemPropertyTpRow,
} from '@/rules/item-calc';
import { ABILITY_CONSTRAINTS } from '@/components/patterns/stat-tiles/ability-defense-stat-model';

const MARTIAL_ARMAMENT_RULES: Partial<CoreRulesMap> = {
  ARMAMENT_PROFICIENCY: {
    table: [
      { martialProf: 0, armamentMax: 3 },
      { martialProf: 1, armamentMax: 8 },
      { martialProf: 2, armamentMax: 12 },
      { martialProf: 3, armamentMax: 18 },
      { martialProf: 4, armamentMax: 24 },
      { martialProf: 5, armamentMax: 30 },
      { martialProf: 6, armamentMax: 36 },
    ],
  },
};

function abilitiesFromScores(scores: Partial<Record<AbilityName, number>>): Abilities {
  return { ...DEFAULT_ABILITIES, ...scores };
}

function abilityPointsSpent(abilities: Abilities, rules?: Partial<CoreRulesMap>): number {
  return ABILITY_ORDER.reduce(
    (sum, key) => sum + calculateAbilityScoreCost(abilities[key] ?? 0, rules),
    0,
  );
}

function negativeAbilitySum(abilities: Abilities): number {
  return ABILITY_ORDER.reduce((sum, key) => {
    const v = abilities[key] ?? 0;
    return v < 0 ? sum + v : sum;
  }, 0);
}

function isL1CustomAbilityDistributionValid(abilities: Abilities): boolean {
  const maxStarting = ABILITY_CONSTRAINTS.getMaxAbility(1);
  if (abilityPointsSpent(abilities) !== 7) return false;
  if (negativeAbilitySum(abilities) < ABILITY_CONSTRAINTS.MAX_NEGATIVE_SUM) return false;
  return ABILITY_ORDER.every((key) => {
    const v = abilities[key] ?? 0;
    return v >= ABILITY_CONSTRAINTS.MIN_ABILITY && v <= maxStarting;
  });
}

function featBudgets(
  level: number,
  archetype: ArchetypeCategory,
  choices: Record<number, 'innate' | 'feat'> = {},
  rules?: Partial<CoreRulesMap>,
) {
  const charFeats = calculateMaxCharacterFeats(level, rules);
  const archFeats = calculateMaxArchetypeFeats(level, archetype, rules, choices);
  return { charFeats, archFeats, total: charFeats + archFeats };
}

function playerDerivedStats(args: {
  level: number;
  archetype: ArchetypeCategory;
  vitality: number;
  hpAlloc: number;
  enAlloc: number;
  highestArchetypeAbility: number;
  powAbil: AbilityName;
  martAbil?: AbilityName;
  powProf: number;
  martProf: number;
  choices?: Record<number, 'innate' | 'feat'>;
  rules?: Partial<CoreRulesMap>;
}) {
  const {
    level,
    archetype,
    vitality,
    hpAlloc,
    enAlloc,
    highestArchetypeAbility,
    powAbil,
    martAbil,
    powProf,
    martProf,
    choices = {},
    rules,
  } = args;

  const abilities = abilitiesFromScores({
    strength: 0,
    vitality,
    agility: 0,
    acuity: 0,
    intelligence: 0,
    charisma: 0,
    [powAbil]: highestArchetypeAbility,
    ...(martAbil && martAbil !== powAbil ? { [martAbil]: highestArchetypeAbility } : {}),
  });

  const progression = calculateArchetypeProgression(level, martProf, powProf, choices, {
    ...rules,
    ...MARTIAL_ARMAMENT_RULES,
  });

  const armamentRules =
    archetype === 'martial'
      ? MARTIAL_ARMAMENT_RULES
      : rules?.ARMAMENT_PROFICIENCY?.table?.length
        ? rules
        : MARTIAL_ARMAMENT_RULES;

  return {
    abilityPts: calculateAbilityPoints(level, false, rules),
    skillPts: calculateSkillPointsForEntity(level, 'character', rules),
    hePool: calculateHealthEnergyPool(level, 'PLAYER', false, rules),
    maxHP: calculateMaxHealth(hpAlloc, vitality, level, powAbil, abilities, rules, martAbil),
    maxEN: calculateMaxEnergyForArchetype(enAlloc, abilities, level, powAbil, martAbil, archetype),
    tp: calculateTrainingPoints(level, highestArchetypeAbility, rules),
    profTotal: calculateProficiency(level, false, rules),
    powProf,
    martProf,
    armamentMax: calculateArmamentProficiency(martProf, armamentRules),
    innateThreshold: progression.innateThreshold,
    innatePools: progression.innatePools,
    innateEnergy: progression.innateEnergy,
    bonusArchFeats: progression.bonusArchetypeFeats,
    ...featBudgets(level, archetype, choices, rules),
    startingCurrency: CHARACTER_STARTING_CURRENCY,
  };
}

function prowessDamageDieLabel(charLevel: number): string | null {
  const levels = availableUnarmedProwessLevels(charLevel);
  const top = levels[levels.length - 1];
  if (!top) return null;
  const match = top.description.match(/(\d+d\d+)/);
  return match?.[1] ?? null;
}

describe('FIX-01 — Player progression: Power archetype', () => {
  const cases = [
    {
      level: 1,
      hp: 9,
      en: 9,
      aa: 3,
      expected: {
        abilityPts: 7,
        skillPts: 3,
        hePool: 18,
        maxHP: 22,
        maxEN: 12,
        tp: 25,
        profTotal: 2,
        powProf: 2,
        martProf: 0,
        armamentMax: 3,
        innateThreshold: 8,
        innatePools: 2,
        innateEnergy: 16,
        charFeats: 1,
        archFeats: 1,
        total: 2,
      },
    },
    {
      level: 3,
      hp: 21,
      en: 21,
      aa: 3,
      expected: {
        abilityPts: 8,
        skillPts: 9,
        hePool: 42,
        maxHP: 36,
        maxEN: 30,
        tp: 35,
        profTotal: 2,
        powProf: 2,
        martProf: 0,
        armamentMax: 3,
        innateThreshold: 8,
        innatePools: 2,
        innateEnergy: 16,
        charFeats: 3,
        archFeats: 3,
        total: 6,
      },
    },
    {
      level: 5,
      hp: 33,
      en: 33,
      aa: 4,
      expected: {
        abilityPts: 8,
        skillPts: 15,
        hePool: 66,
        maxHP: 50,
        maxEN: 53,
        tp: 50,
        profTotal: 3,
        powProf: 3,
        martProf: 0,
        armamentMax: 3,
        innateThreshold: 9,
        innatePools: 3,
        innateEnergy: 27,
        charFeats: 5,
        archFeats: 5,
        total: 10,
      },
    },
    {
      level: 10,
      hp: 63,
      en: 63,
      aa: 5,
      expected: {
        abilityPts: 10,
        skillPts: 30,
        hePool: 126,
        maxHP: 85,
        maxEN: 113,
        tp: 90,
        profTotal: 4,
        powProf: 4,
        martProf: 0,
        armamentMax: 3,
        innateThreshold: 11,
        innatePools: 5,
        innateEnergy: 55,
        charFeats: 10,
        archFeats: 10,
        total: 20,
      },
    },
  ] as const;

  it.each(cases)(
    'level $level matches SoC power progression',
    ({ level, hp, en, aa, expected }) => {
      const powProf = expected.powProf;
      const got = playerDerivedStats({
        level,
        archetype: 'power',
        vitality: 1,
        hpAlloc: hp,
        enAlloc: en,
        highestArchetypeAbility: aa,
        powAbil: 'charisma',
        powProf,
        martProf: 0,
      });
      expect(got).toMatchObject(expected);
      expect(got.startingCurrency).toBe(200);
    },
  );

  it('negative Vitality applies once, not per level (SoC)', () => {
    const abilities = abilitiesFromScores({ vitality: -2, charisma: 3 });
    expect(calculateMaxHealth(10, -2, 1, 'charisma', abilities, undefined, undefined)).toBe(20);
    expect(calculateMaxHealth(30, -2, 5, 'charisma', abilities, undefined, undefined)).toBe(40);
    expect(calculateMaxHealth(60, -2, 10, 'charisma', abilities, undefined, undefined)).toBe(70);
  });
});

describe('FIX-02 — Player progression: Powered-Martial archetype', () => {
  const rows = [
    {
      level: 1,
      hp: 10,
      en: 8,
      aa: 2,
      powProf: 1,
      martProf: 1,
      choices: {} as Record<number, 'innate' | 'feat'>,
      expected: {
        abilityPts: 7,
        skillPts: 3,
        hePool: 18,
        maxHP: 24,
        maxEN: 10,
        tp: 24,
        armamentMax: 8,
        innateThreshold: 6,
        innatePools: 1,
        innateEnergy: 6,
        charFeats: 1,
        bonusArchFeats: 1,
        archFeats: 2,
        total: 3,
      },
    },
    {
      level: 3,
      hp: 22,
      en: 20,
      aa: 2,
      powProf: 1,
      martProf: 1,
      choices: {},
      expected: {
        abilityPts: 8,
        skillPts: 9,
        hePool: 42,
        maxHP: 40,
        maxEN: 26,
        tp: 32,
        armamentMax: 8,
        innateThreshold: 6,
        innatePools: 1,
        innateEnergy: 6,
        charFeats: 3,
        bonusArchFeats: 1,
        archFeats: 4,
        total: 7,
      },
    },
    {
      level: 5,
      hp: 36,
      en: 30,
      aa: 3,
      powProf: 2,
      martProf: 1,
      choices: { 4: 'innate' as const },
      expected: {
        abilityPts: 8,
        skillPts: 15,
        hePool: 66,
        maxHP: 58,
        maxEN: 45,
        tp: 45,
        armamentMax: 8,
        innateThreshold: 7,
        innatePools: 2,
        innateEnergy: 14,
        charFeats: 5,
        bonusArchFeats: 1,
        archFeats: 6,
        total: 11,
      },
    },
    {
      level: 10,
      hp: 66,
      en: 60,
      aa: 4,
      powProf: 2,
      martProf: 2,
      choices: { 4: 'innate', 7: 'innate', 10: 'feat' },
      expected: {
        abilityPts: 10,
        skillPts: 30,
        hePool: 126,
        maxHP: 98,
        maxEN: 100,
        tp: 80,
        armamentMax: 12,
        innateThreshold: 8,
        innatePools: 3,
        innateEnergy: 24,
        charFeats: 10,
        bonusArchFeats: 2,
        archFeats: 12,
        total: 22,
      },
    },
  ] as const;

  function poweredMartialGot(row: (typeof rows)[number]) {
    return playerDerivedStats({
      level: row.level,
      archetype: 'powered-martial',
      vitality: 2,
      hpAlloc: row.hp,
      enAlloc: row.en,
      highestArchetypeAbility: row.aa,
      powAbil: 'charisma',
      martAbil: 'strength',
      powProf: row.powProf,
      martProf: row.martProf,
      choices: row.choices,
    });
  }

  it.each(rows.filter((r) => r.level === 1 || r.level === 3))(
    'level $level powered-martial progression',
    (row) => {
      expect(poweredMartialGot(row)).toMatchObject(row.expected);
    },
  );

  it.each(rows.filter((r) => r.level === 5 || r.level === 10))(
    'level $level powered-martial progression (non-innate fields only; innate SoC deltas are it.fails)',
    (row) => {
      expect(poweredMartialGot(row)).toMatchObject({
        abilityPts: row.expected.abilityPts,
        skillPts: row.expected.skillPts,
        hePool: row.expected.hePool,
        maxHP: row.expected.maxHP,
        maxEN: row.expected.maxEN,
        tp: row.expected.tp,
        armamentMax: row.expected.armamentMax,
        charFeats: row.expected.charFeats,
        bonusArchFeats: row.expected.bonusArchFeats,
        archFeats: row.expected.archFeats,
        total: row.expected.total,
      });
    },
  );

  it.fails('FIX-02 L5 innateThreshold 7 [DELTA vs master 8 on first innate milestone]', () => {
    expect(poweredMartialGot(rows[2]!).innateThreshold).toBe(7);
  });

  it.fails('FIX-02 L10 innateThreshold 8 [DELTA vs master 9]', () => {
    expect(poweredMartialGot(rows[3]!).innateThreshold).toBe(8);
  });

  it.fails('FIX-02 L5 innateEnergy 14 [DELTA vs master 16]', () => {
    expect(poweredMartialGot(rows[2]!).innateEnergy).toBe(14);
  });

  it.fails('FIX-02 L10 innateEnergy 24 [DELTA vs master 27]', () => {
    expect(poweredMartialGot(rows[3]!).innateEnergy).toBe(24);
  });
});

describe('FIX-03 — Player progression: Martial archetype', () => {
  const rows = [
    {
      level: 1,
      hp: 12,
      en: 6,
      aa: 3,
      martProf: 2,
      expected: {
        abilityPts: 7,
        skillPts: 3,
        hePool: 18,
        maxHP: 26,
        maxEN: 9,
        tp: 25,
        profTotal: 2,
        armamentMax: 12,
        innateThreshold: 0,
        innatePools: 0,
        innateEnergy: 0,
        charFeats: 1,
        bonusArchFeats: 2,
        archFeats: 3,
        total: 4,
      },
    },
    {
      level: 3,
      hp: 28,
      en: 14,
      aa: 3,
      martProf: 2,
      expected: {
        abilityPts: 8,
        skillPts: 9,
        hePool: 42,
        maxHP: 46,
        maxEN: 23,
        tp: 35,
        profTotal: 2,
        armamentMax: 12,
        charFeats: 3,
        bonusArchFeats: 2,
        archFeats: 5,
        total: 8,
      },
    },
    {
      level: 5,
      hp: 44,
      en: 22,
      aa: 4,
      martProf: 3,
      expected: {
        abilityPts: 8,
        skillPts: 15,
        hePool: 66,
        maxHP: 66,
        maxEN: 42,
        tp: 50,
        profTotal: 3,
        armamentMax: 18,
        charFeats: 5,
        bonusArchFeats: 3,
        archFeats: 8,
        total: 13,
      },
    },
    {
      level: 10,
      hp: 86,
      en: 40,
      aa: 5,
      martProf: 4,
      expected: {
        abilityPts: 10,
        skillPts: 30,
        hePool: 126,
        maxHP: 118,
        maxEN: 90,
        tp: 90,
        profTotal: 4,
        armamentMax: 24,
        charFeats: 10,
        bonusArchFeats: 5,
        archFeats: 15,
        total: 25,
      },
    },
  ] as const;

  it.each(rows)('level $level martial progression', (row) => {
    const got = playerDerivedStats({
      level: row.level,
      archetype: 'martial',
      vitality: 2,
      hpAlloc: row.hp,
      enAlloc: row.en,
      highestArchetypeAbility: row.aa,
      powAbil: 'charisma',
      martAbil: 'strength',
      powProf: 0,
      martProf: row.martProf,
    });
    expect(got).toMatchObject(row.expected);
  });
});

describe('FIX-04 — Ability point costs & character ability bounds', () => {
  it.each([
    [-2, -2],
    [-1, -1],
    [0, 0],
    [3, 3],
    [4, 4],
    [5, 6],
    [6, 8],
    [10, 16],
  ] as const)('cumulative cost to reach %i is %i', (score, expected) => {
    expect(calculateAbilityScoreCost(score)).toBe(expected);
  });

  it('validates L1 arrays against SoC custom distribution rules', () => {
    const valid = abilitiesFromScores({
      strength: 3,
      vitality: 3,
      agility: 2,
      acuity: 2,
      intelligence: -1,
      charisma: -2,
    });
    expect(abilityPointsSpent(valid)).toBe(7);
    expect(isL1CustomAbilityDistributionValid(valid)).toBe(true);

    const invalidNeg = abilitiesFromScores({
      strength: 3,
      vitality: 3,
      agility: 3,
      acuity: 2,
      intelligence: -2,
      charisma: -2,
    });
    expect(abilityPointsSpent(invalidNeg)).toBe(7);
    expect(isL1CustomAbilityDistributionValid(invalidNeg)).toBe(false);
  });

  it('L10 array at full ability budget is legal', () => {
    const abilities = abilitiesFromScores({
      strength: 5,
      vitality: 2,
      agility: 2,
      acuity: 1,
      intelligence: 0,
      charisma: -1,
    });
    expect(abilityPointsSpent(abilities)).toBe(10);
    expect(
      findCharacterLegalityViolations({ level: 10, abilities }, 'loaded').warnings.some(
        (w) => w.code === 'ability_points_over_budget',
      ),
    ).toBe(false);
  });

  it('rejects permanent ability below −2 and above +10', () => {
    const below = findCharacterLegalityViolations(
      {
        level: 1,
        abilities: abilitiesFromScores({
          strength: -3,
          vitality: 0,
          agility: 0,
          acuity: 0,
          intelligence: 0,
          charisma: 0,
        }),
      },
      'loaded',
    );
    expect(below.warnings.some((w) => w.code === 'ability_below_floor')).toBe(true);
    expect(canIncreaseAbility(10, 99, false, false)).toBe(false);
    expect(canIncreaseAbility(11, 99, false, false)).toBe(false);
  });
});

describe('FIX-05 — unproficientBonus', () => {
  it.each([
    [-4, -8],
    [-2, -4],
    [-1, -2],
    [0, 0],
    [1, 1],
    [2, 1],
    [3, 2],
    [4, 2],
    [5, 3],
  ] as const)('ability %i → %i', (ability, expected) => {
    expect(unproficientBonus(ability)).toBe(expected);
  });
});

describe('FIX-06 — Skills & defenses', () => {
  const agiTwo: Abilities = abilitiesFromScores({ agility: 2 });

  it('species skills cost 0 SP at proficiency value 0', () => {
    const speciesIds = new Set(['species-a', 'species-b']);
    const meta = new Map([
      ['base', { isSubSkill: false }],
      ['species-a', { isSubSkill: false }],
      ['species-b', { isSubSkill: false }],
    ]);
    const spent = calculateSimpleSkillPointsSpent(
      { 'species-a': 0, 'species-b': 0 },
      speciesIds,
      meta,
    );
    expect(spent).toBe(0);
    expect(getTotalSkillPoints(1, 'character')).toBe(3);
  });

  it('base skill AGI=2 progression matches SoC SP totals', () => {
    let allocations: Record<string, number> = {};
    const meta = new Map([['athletics', { isSubSkill: false }]]);
    const spent = () => calculateSimpleSkillPointsSpent(allocations, new Set(), meta);

    allocations = { athletics: 0 };
    expect(spent()).toBe(1);
    expect(calculateSkillBonusWithProficiency('agility', 0, agiTwo, true)).toBe(2);

    allocations = { athletics: 3 };
    expect(spent()).toBe(4);
    expect(calculateSkillBonusWithProficiency('agility', 3, agiTwo, true)).toBe(5);

    allocations = { athletics: 4 };
    expect(spent()).toBe(7);
    expect(calculateSkillBonusWithProficiency('agility', 4, agiTwo, true)).toBe(6);
  });

  it('sub-skill under base value 4 with AGI=2 matches SoC', () => {
    const baseVal = 4;
    const abilities = agiTwo;
    expect(
      calculateSubSkillBonusWithProficiency('agility', baseVal, 1, true, abilities, true),
    ).toBe(2 + baseVal + 1);
    const meta = new Map([
      ['base', { isSubSkill: false }],
      ['sub', { isSubSkill: true }],
    ]);
    const spentBaseOnly = calculateSimpleSkillPointsSpent({ base: baseVal }, new Set(), meta);
    const spentProf =
      calculateSimpleSkillPointsSpent({ base: baseVal, sub: 1 }, new Set(), meta) - spentBaseOnly;
    expect(spentProf).toBe(1);
    const spentTo3 =
      calculateSimpleSkillPointsSpent({ base: baseVal, sub: 3 }, new Set(), meta) - spentBaseOnly;
    expect(spentTo3).toBe(3);
    const spentTo4 =
      calculateSimpleSkillPointsSpent({ base: baseVal, sub: 4 }, new Set(), meta) - spentBaseOnly;
    expect(spentTo4).toBe(5);
    expect(
      calculateSubSkillBonusWithProficiency('agility', baseVal, 4, true, abilities, true),
    ).toBe(10);
    expect(
      calculateSubSkillBonusWithProficiency('agility', 0, baseVal, true, abilities, false),
    ).toBe(6);
  });

  it('defense allocation: Fortitude +3 at L3 and Evasion not purchasable', () => {
    const vit = 1;
    const fortitudeSkillPts = 3;
    expect(canIncreaseDefense(fortitudeSkillPts, 3, vit, 6)).toBe(false);
    expect(canIncreaseDefense(2, 3, vit, 6)).toBe(true);
    const { defenseBonuses, defenseScores } = calculateDefenses(
      abilitiesFromScores({ vitality: vit }),
      { ...DEFAULT_DEFENSE_SKILLS, fortitude: fortitudeSkillPts },
    );
    expect(defenseBonuses.fortitude).toBe(vit + fortitudeSkillPts);
    expect(defenseScores.fortitude).toBe(COMBAT_DEFAULTS.BASE_DEFENSE + defenseBonuses.fortitude);
    expect(defenseScores.fortitude).toBe(14);
    expect(fortitudeSkillPts * DEFAULT_SKILL_ALLOCATION_RULES.defenseIncreaseCost).toBe(6);
    expect('evasion' in DEFAULT_DEFENSE_SKILLS).toBe(false);
  });
});

describe('FIX-07 — Creatures: sub-levels 0.25 / 0.5 / 0.75', () => {
  const rows = [
    {
      level: 0.25,
      expected: {
        hePool: 8,
        abilityPts: 2,
        skillPts: 2,
        featPts: 1,
        prof: 1,
        baseTP: 6,
        totalTP: 6,
        currency: 50,
      },
    },
    {
      level: 0.5,
      expected: {
        hePool: 15,
        abilityPts: 4,
        skillPts: 3,
        featPts: 2,
        prof: 1,
        baseTP: 11,
        totalTP: 12,
        currency: 100,
      },
    },
    {
      level: 0.75,
      expected: {
        hePool: 23,
        abilityPts: 6,
        skillPts: 4,
        featPts: 3,
        prof: 2,
        baseTP: 17,
        totalTP: 18,
        currency: 150,
      },
    },
  ] as const;

  it.each(rows)(
    'sub-level $level budgets that match SoC ceil(L×L1) math',
    ({ level, expected }) => {
      expect(calculateHealthEnergyPool(level, 'CREATURE', true)).toBe(expected.hePool);
      expect(calculateAbilityPoints(level, true)).toBe(expected.abilityPts);
      expect(calculateProficiency(level, true)).toBe(expected.prof);
      expect(calculateCreatureFeatPoints(level, 0)).toBe(expected.featPts);
      expect(calculateCreatureTrainingPoints(level, 0)).toBe(expected.baseTP);
    },
  );

  it.fails('FIX-07 skillPts sub-level uses ceil(5×L) [DELTA vs master floor-to-1]', () => {
    // Master: calculateSkillPointsForEntity treats sub-levels as L1 (5 SP). SoC: ceil(5×L).
    expect(calculateSkillPointsForEntity(0.25, 'creature')).toBe(2);
    expect(calculateSkillPointsForEntity(0.5, 'creature')).toBe(3);
    expect(calculateSkillPointsForEntity(0.75, 'creature')).toBe(4);
  });

  it.fails('FIX-07 totalTP sub-level excludes ability add-on [DELTA vs master]', () => {
    // Master adds highest non-VIT ability to sub-level TP; SoC totalTP equals baseTP at A=2.
    expect(calculateCreatureTrainingPoints(0.25, 2)).toBe(6);
    expect(calculateCreatureTrainingPoints(0.5, 2)).toBe(12);
    expect(calculateCreatureTrainingPoints(0.75, 2)).toBe(18);
  });

  it.fails('FIX-07 currency sub-level uses ceil(200×L) [DELTA vs master growth curve]', () => {
    expect(calculateCreatureCurrency(0.25)).toBe(50);
    expect(calculateCreatureCurrency(0.5)).toBe(100);
    expect(calculateCreatureCurrency(0.75)).toBe(150);
  });
});

describe('FIX-08 — Creatures: integer levels & ability bounds', () => {
  it('L1 and L5 creature budgets (A=3 / A=4)', () => {
    expect(calculateHealthEnergyPool(1, 'CREATURE', true)).toBe(30);
    expect(calculateAbilityPoints(1, true)).toBe(7);
    expect(calculateSkillPointsForEntity(1, 'creature')).toBe(5);
    expect(calculateCreatureFeatPoints(1, 0)).toBe(4);
    expect(calculateProficiency(1, true)).toBe(2);
    expect(calculateCreatureTrainingPoints(1, 3)).toBe(25);
    expect(calculateCreatureCurrency(1)).toBe(200);
    const bounds = getCreatureAbilityBounds();
    expect(bounds).toEqual({ min: -4, max: 10 });

    expect(calculateHealthEnergyPool(5, 'CREATURE', true)).toBe(78);
    expect(calculateAbilityPoints(5, true)).toBe(8);
    expect(calculateSkillPointsForEntity(5, 'creature')).toBe(17);
    expect(calculateCreatureFeatPoints(5, 0)).toBe(8);
    expect(calculateProficiency(5, true)).toBe(3);
    expect(calculateCreatureTrainingPoints(5, 4)).toBe(50);
    expect(calculateCreatureCurrency(5)).toBe(885);
  });

  it('creature absolute ceiling via canIncreaseAbility (non-creation, isCreature)', () => {
    const bounds = getCreatureAbilityBounds();
    expect(bounds).toEqual({ min: -4, max: 10 });
    expect(canIncreaseAbility(9, 99, false, true)).toBe(true);
    expect(canIncreaseAbility(10, 99, false, true)).toBe(false);
  });

  it.fails('FIX-08 creature ability floor −4 valid / −5 invalid [no src/rules validation API]', () => {
    const validate = (rulesBarrel as { isCreatureAbilityScoreLegal?: (score: number) => boolean })
      .isCreatureAbilityScoreLegal;
    expect(typeof validate).toBe('function');
    expect(validate!(-4)).toBe(true);
    expect(validate!(-5)).toBe(false);
    expect(validate!(10)).toBe(true);
    expect(validate!(11)).toBe(false);
  });

  it.fails('FIX-08 L1 creature array [4,4,3,2,−3,−3] cost 7 VALID [no src/rules allocation API]', () => {
    const validate = (
      rulesBarrel as {
        isCreatureAbilityAllocationValid?: (scores: Abilities, level: number) => boolean;
      }
    ).isCreatureAbilityAllocationValid;
    expect(typeof validate).toBe('function');
    const l1Creature = abilitiesFromScores({
      strength: 4,
      vitality: 4,
      agility: 3,
      acuity: 2,
      intelligence: -3,
      charisma: -3,
    });
    expect(abilityPointsSpent(l1Creature)).toBe(7);
    expect(validate!(l1Creature, 1)).toBe(true);
  });
});

describe('FIX-09 — Unarmed Prowess', () => {
  it.each([
    [1, 10],
    [2, 16],
    [3, 22],
    [4, 28],
    [5, 34],
  ] as const)('prowess tier %i TP cost %i', (tier, tp) => {
    expect(computeUnarmedProwessTpCost(tier)).toBe(tp);
  });

  it.each([
    [1, null],
    [4, '1d2'],
    [8, '1d4'],
    [12, '1d6'],
    [16, '1d8'],
  ] as const)('character level %i die step %s', (charLevel, die) => {
    expect(prowessDamageDieLabel(charLevel)).toBe(die);
  });

  it('unproficient attack and damage use unproficientBonus', () => {
    const abilities = abilitiesFromScores({ strength: 3 });
    const bonuses = calculateBonuses(0, 0, abilities);
    expect(bonuses.strength.unprof).toBe(2);
    expect(unproficientBonus(3)).toBe(2);
    expect(unproficientBonus(-2)).toBe(-4);
  });

  it('FIX-09 L20 TP 40 already matches master via tier 6 cost', () => {
    expect(computeUnarmedProwessTpCost(6)).toBe(40);
  });

  it.fails('FIX-09 L20 1d10 die cap [DELTA vs master — 5 tiers only through 1d8]', () => {
    expect(prowessDamageDieLabel(20)).toBe('1d10');
  });
});

describe('FIX-10 — Worked power build (fractional TP round-up)', () => {
  const db = snapshotParts([PART_IDS.MAGIC_DAMAGE, PART_IDS.POWER_RANGE, 372]);
  const [magic, range, half] = db;

  function powerTp(level383: number) {
    return computePartTrainingPoints(range!, { op_1_lvl: level383 });
  }

  it('combined EN and TP for Magic Damage + Range + Half-Damage on Fail', () => {
    const payload = [
      { id: Number(magic!.id), name: magic!.name, op_1_lvl: 3 },
      { id: Number(range!.id), name: range!.name, op_1_lvl: 1 },
      { id: 372, name: half!.name, op_1_lvl: 0 },
    ];
    const costs = calculatePowerCosts(payload, db);
    expect(costs.totalEnergy).toBe(11);
    expect(costs.totalTP).toBe(8);
  });

  it('Power Range (#383) TP by option level', () => {
    expect(powerTp(0)).toBe(1);
    expect(powerTp(1)).toBe(2);
    expect(powerTp(3)).toBe(3);
  });
});

describe('FIX-11 — Worked technique build', () => {
  const db = snapshotParts([
    PART_IDS.BLEED,
    PART_IDS.ADD_WEAPON_TO_TECHNIQUE,
    PART_IDS.QUICK_OR_FREE_ACTION,
  ]);

  it('main build EN=10 and TP=3', () => {
    const costs = calculateTechniqueCosts(
      [
        { id: PART_IDS.BLEED, name: 'Bleed', op_1_lvl: 1 },
        { id: PART_IDS.ADD_WEAPON_TO_TECHNIQUE, name: 'Add Weapon to Technique' },
        { id: PART_IDS.QUICK_OR_FREE_ACTION, name: 'Quick or Free Action' },
      ],
      db,
    );
    expect(costs.totalEnergy).toBe(10);
    expect(costs.totalTP).toBe(3);
  });

  it.fails('FIX-11 sub-case A repeated Bleed TP paid once at max level [DELTA vs master]', () => {
    const bleedTwice = calculateTechniqueCosts(
      [
        { id: PART_IDS.BLEED, name: 'Bleed', op_1_lvl: 1 },
        { id: PART_IDS.BLEED, name: 'Bleed', op_1_lvl: 2 },
      ],
      db,
    );
    expect(bleedTwice.totalEnergy).toBe(13);
    expect(bleedTwice.totalTP).toBe(4);
  });

  it('sub-case B 1 EN minimum floor on tiny positive costs', () => {
    const tiny = calculateTechniqueCosts(
      [{ id: 9999, name: 'Tiny', op_1_lvl: 0 }],
      [
        {
          id: '9999',
          name: 'Tiny',
          description: 'test',
          category: 'Test',
          mechanic: true,
          base_en: 0.5,
          base_tp: 0,
          percentage: true,
          op_1_en: 0.875,
        },
      ],
    );
    expect(tiny.totalEnergy).toBe(1);
    const negative = calculateTechniqueCosts(
      [{ id: 9998, name: 'Neg', op_1_lvl: 0 }],
      [
        {
          id: '9998',
          name: 'Neg',
          description: 'test',
          category: 'Test',
          mechanic: true,
          base_en: 0.5,
          base_tp: 0,
          percentage: false,
          op_1_en: -1,
        },
      ],
    );
    expect(negative.totalEnergy).toBe(1);
  });
});

describe('FIX-12 — Worked armament builds', () => {
  function itemProp(
    row: Omit<ItemPropertyTpRow, 'description'> & { description?: string },
  ): ItemPropertyTpRow {
    return { description: '', ...row };
  }

  const chainmailProps: ItemPropertyTpRow[] = [
    itemProp({
      id: '19',
      name: 'Bludgeoning Vulnerability',
      base_ip: -1.5,
      base_tp: 0,
      base_c: -1,
    }),
    itemProp({ id: '16', name: 'Armor Base', base_ip: 2, base_tp: 0, base_c: 0 }),
    itemProp({
      id: '1',
      name: 'Damage Reduction',
      base_ip: 1.5,
      op_1_ip: 1.5,
      base_tp: 2,
      op_1_tp: 2,
      base_c: 3.5,
      op_1_c: 3.5,
    }),
    itemProp({ id: '22', name: 'Critical Range +1', base_ip: 0.5, base_tp: 2, base_c: 1.5 }),
    itemProp({
      id: '2',
      name: 'Armor Strength Requirement',
      base_ip: -1.5,
      base_tp: 1,
      base_c: 2.5,
    }),
  ];

  const longbowProps: ItemPropertyTpRow[] = [
    itemProp({
      id: String(PROPERTY_IDS.WEAPON_DAMAGE),
      name: 'Weapon Damage',
      base_ip: 2,
      op_1_ip: 1,
      base_tp: 2,
      op_1_tp: 1,
      base_c: 2,
      op_1_c: 1,
    }),
    itemProp({
      id: String(PROPERTY_IDS.RANGE),
      name: 'Range',
      base_ip: 1,
      op_1_ip: 1,
      base_tp: 1,
      op_1_tp: 1,
      base_c: 0.5,
      op_1_c: 0.5,
    }),
    itemProp({
      id: String(PROPERTY_IDS.TWO_HANDED),
      name: 'Two-Handed',
      base_ip: -1.5,
      base_tp: 2,
      base_c: 1.5,
    }),
    itemProp({
      id: String(PROPERTY_IDS.AMMUNITION),
      name: 'Ammunition',
      base_ip: -0.5,
      base_tp: 1,
      base_c: -0.5,
    }),
  ];

  it('build A chainmail shirt totals', () => {
    const refs = [
      { id: 19, name: 'Bludgeoning Vulnerability' },
      { id: 16, name: 'Armor Base' },
      { id: 1, name: 'Damage Reduction', op_1_lvl: 2 },
      { id: 22, name: 'Critical Range +1' },
      { id: 2, name: 'Armor Strength Requirement' },
    ];
    const costs = calculateItemCosts(refs, chainmailProps);
    expect(costs.totalIP).toBe(4);
    expect(costs.totalTP).toBe(9);
    expect(costs.totalCurrency).toBe(13.5);
  });

  it('build B custom longbow totals', () => {
    const refs = [
      { id: PROPERTY_IDS.WEAPON_DAMAGE, name: 'Weapon Damage', op_1_lvl: 2 },
      { id: PROPERTY_IDS.RANGE, name: 'Range', op_1_lvl: 1 },
      { id: PROPERTY_IDS.TWO_HANDED, name: 'Two-Handed' },
      { id: PROPERTY_IDS.AMMUNITION, name: 'Ammunition' },
    ];
    const costs = calculateItemCosts(refs, longbowProps);
    expect(costs.totalIP).toBe(4);
    expect(costs.totalTP).toBe(9);
    expect(costs.totalCurrency).toBe(6);
  });

  it('rarity IP band is half-open at Common/Uncommon boundary (no 4.0–4.01 gap)', () => {
    expect(calculateCurrencyCostAndRarity(0, 4).rarity).toBe('Common');
    expect(calculateCurrencyCostAndRarity(0, 4.01).rarity).toBe('Uncommon');
  });
});

describe('FIX-13 — Missing-TP error behavior', () => {
  const validPart = {
    id: 1,
    name: 'Valid',
    base_tp: 2,
    op_1_tp: 1,
  };

  it('valid 2 TP when op_1_tp is null at level 0', () => {
    expect(
      computePartTrainingPoints(
        { ...validPart, op_1_tp: null as unknown as number },
        { op_1_lvl: 0 },
      ),
    ).toBe(2);
  });

  it.fails('FIX-13 base_tp null must error, never 0 [DELTA vs master || 0]', () => {
    expect(() =>
      computePartTrainingPoints(
        { id: 1, name: 'Bad', base_tp: null as unknown as number, op_1_tp: 0 },
        {},
      ),
    ).toThrow();
  });

  it.fails('FIX-13 base_tp NaN must error [DELTA vs master]', () => {
    expect(() =>
      computePartTrainingPoints({ id: 1, name: 'Bad', base_tp: Number.NaN, op_1_tp: 0 }, {}),
    ).toThrow();
  });

  it.fails('FIX-13 op_1_tp null with op_1_lvl>0 must error [DELTA vs master]', () => {
    expect(() =>
      computePartTrainingPoints(
        { id: 1, name: 'Bad', base_tp: 2, op_1_tp: null as unknown as number },
        { op_1_lvl: 1 },
      ),
    ).toThrow();
  });

  it.fails('FIX-13 op_1_tp NaN with op_1_lvl 2 must error [DELTA vs master returns 2]', () => {
    expect(() =>
      computePartTrainingPoints(
        { id: 1, name: 'Bad', base_tp: 2, op_1_tp: Number.NaN },
        { op_1_lvl: 2 },
      ),
    ).toThrow();
  });

  it.fails('FIX-13 unknown part id must error, never 0 TP [DELTA vs master skip]', () => {
    expect(() =>
      calculatePowerCosts([{ id: 999999, name: 'Missing', op_1_lvl: 1 }], []),
    ).toThrow();
  });
});

type RulesBarrelWithCombat = typeof rulesBarrel & {
  getDyingDamageDice?: (turn: number) => string;
  isDying?: (currentHp: number) => boolean;
  isDead?: (currentHp: number, maxHp: number) => boolean;
  canSpendEnergy?: (currentEn: number, cost: number) => boolean;
  applyEnergyCost?: (currentEn: number, cost: number) => number;
  applyEnergyChange?: (currentEn: number, delta: number, maxEn: number) => number;
};

function rulesCombatExport<Fn extends (...args: never[]) => unknown>(name: keyof RulesBarrelWithCombat): Fn {
  const value = (rulesBarrel as RulesBarrelWithCombat)[name];
  expect(typeof value).toBe('function');
  return value as Fn;
}

describe('FIX-14 — Dying dice & energy bounds', () => {
  it.fails('FIX-14 dying dice doubling turns 1–5 [no src/rules API yet]', () => {
    const getDyingDamageDice = rulesCombatExport<(turn: number) => string>(
      'getDyingDamageDice',
    );
    expect(getDyingDamageDice(1)).toBe('1d4');
    expect(getDyingDamageDice(2)).toBe('2d4');
    expect(getDyingDamageDice(3)).toBe('4d4');
    expect(getDyingDamageDice(4)).toBe('8d4');
    expect(getDyingDamageDice(5)).toBe('16d4');
  });

  it.fails('FIX-14 dying at HP<=0, dead at HP<=-maxHP [no src/rules API yet]', () => {
    const isDying = rulesCombatExport<(hp: number) => boolean>('isDying');
    const isDead = rulesCombatExport<(hp: number, maxHp: number) => boolean>('isDead');
    expect(isDying(0)).toBe(true);
    expect(isDying(-1)).toBe(true);
    expect(isDead(-25, 25)).toBe(true);
  });

  it.fails('FIX-14 EN spend cannot go below 0 [no src/rules API yet]', () => {
    const canSpendEnergy = rulesCombatExport<(current: number, cost: number) => boolean>(
      'canSpendEnergy',
    );
    const applyEnergyCost = rulesCombatExport<(current: number, cost: number) => number>(
      'applyEnergyCost',
    );
    expect(canSpendEnergy(5, 6)).toBe(false);
    expect(applyEnergyCost(10, 10)).toBe(0);
  });

  it.fails('FIX-14 Over Energized may exceed maxEN [no src/rules API yet]', () => {
    const applyEnergyChange = rulesCombatExport<(current: number, delta: number, max: number) => number>(
      'applyEnergyChange',
    );
    expect(applyEnergyChange(12, 5, 12)).toBe(17);
  });
});
