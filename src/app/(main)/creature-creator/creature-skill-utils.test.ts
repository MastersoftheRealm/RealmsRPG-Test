import { describe, expect, it } from 'vitest';
import type { Skill } from '@/hooks';
import { buildSkillRows } from '@/components/patterns/list/creature-stat-block-display-data';
import { UNPROFICIENT_SKILL_ALLOCATION } from '@/lib/game/skill-allocation';
import { buildSubSkillNames, getCreatureSkillBonus } from './creature-creator-skill-bonus';
import {
  allocationsToCreatureSkills,
  creatureSkillsToAllocations,
  rawRecordToCreatureState,
} from './creature-skill-utils';
import type { CreatureData } from '@/components/patterns/list/creature-stat-block-types';
import { initialState } from './creature-creator-constants';
import type { CreatureSkill, CreatureState } from './creature-creator-types';

describe('rawRecordToCreatureState inventory (TASK-812)', () => {
  it('migrates a mixed armaments bag into kind buckets', () => {
    const state = rawRecordToCreatureState({
      name: 'Goblin',
      armaments: [
        { id: 'w1', name: 'Spear', type: 'weapon', tp: 1, currency: 10, rarity: 'Common' },
        { id: 'e1', name: 'Torch', type: 'equipment', tp: 0, currency: 1, rarity: 'Common' },
      ],
    });
    expect(state.weapons.map((i) => i.id)).toEqual(['w1']);
    expect(state.equipment.map((i) => i.id)).toEqual(['e1']);
    expect(state.armor).toEqual([]);
    expect(state.shields).toEqual([]);
    expect(state.enableArmaments).toBe(true);
  });

  it('keeps kind buckets and ignores leftover armaments', () => {
    const state = rawRecordToCreatureState({
      name: 'Knight',
      weapons: [{ id: 'w2', name: 'Sword', type: 'weapon', tp: 2, currency: 20, rarity: 'Common' }],
      armor: [],
      shields: [],
      equipment: [],
      armaments: [
        { id: 'stale', name: 'Stale', type: 'weapon', tp: 1, currency: 1, rarity: 'Common' },
      ],
    });
    expect(state.weapons.map((i) => i.id)).toEqual(['w2']);
  });

  it('drops a sub-skill whose base skill is gone (86e3jx4dp)', () => {
    const codex = [
      { id: '20', name: 'Craft' },
      { id: '21', name: 'Smith', base_skill_id: 20 },
      { id: '10', name: 'Athletics' },
    ] as Skill[];
    const allocations = creatureSkillsToAllocations(
      [
        { id: '10', name: 'Athletics', value: 1, proficient: true },
        {
          id: '21',
          name: 'Smith',
          value: 1,
          proficient: true,
          isSubSkill: true,
          baseSkillId: '20',
        },
      ],
      codex,
    );
    expect(allocations['10']).toBe(1);
    expect(allocations['21']).toBeUndefined();
  });

  it('round-trips an unproficient base skill and its sub-skills', () => {
    const codex = [
      { id: '10', name: 'Athletics' },
      { id: '11', name: 'Climbing', base_skill_id: 10 },
    ] as Skill[];
    const saved = allocationsToCreatureSkills(
      {
        '10': UNPROFICIENT_SKILL_ALLOCATION,
        '11': UNPROFICIENT_SKILL_ALLOCATION,
      },
      codex,
    );
    expect(saved).toEqual([
      expect.objectContaining({
        id: '10',
        value: 0,
        proficient: false,
        isSubSkill: false,
      }),
      expect.objectContaining({
        id: '11',
        value: 0,
        proficient: false,
        isSubSkill: true,
        baseSkillId: '10',
      }),
    ]);
    const loaded = creatureSkillsToAllocations(saved, codex);
    expect(loaded['10']).toBe(UNPROFICIENT_SKILL_ALLOCATION);
    expect(loaded['11']).toBe(UNPROFICIENT_SKILL_ALLOCATION);
  });
});

describe('creature skill bonus vs stat block', () => {
  it('stat-block bonus matches getCreatureSkillBonus when the row carries a saved parent id', () => {
    const codexSkills = [
      { id: '5', name: 'Craft', ability: 'acuity' },
      { id: '99', name: 'Smithing', ability: 'acuity' },
    ] as Skill[];
    const parentRow: CreatureSkill = {
      id: '5',
      name: 'Craft',
      value: 2,
      proficient: true,
    };
    const skillRow: CreatureSkill = {
      id: '99',
      name: 'Smithing',
      value: 1,
      proficient: true,
      baseSkillId: '5',
    };
    const creatureState: CreatureState = {
      ...initialState,
      name: 'Tester',
      abilities: { ...initialState.abilities, acuity: 2 },
      skills: [parentRow, skillRow],
    };
    const creatureData = {
      id: 'c-smith',
      name: 'Tester',
      abilities: creatureState.abilities,
      skills: [parentRow, skillRow],
    } satisfies CreatureData;
    const subNames = buildSubSkillNames(codexSkills);
    const bonus = getCreatureSkillBonus(
      skillRow,
      creatureState,
      codexSkills,
      subNames,
      new Map([
        ['Craft', 'acuity'],
        ['Smithing', 'acuity'],
      ]),
    );
    const rows = buildSkillRows(creatureData, creatureState.skills, codexSkills);
    const smithRow = rows.find((row) => row.name === 'Smithing');
    expect(smithRow?.bonus).toBe(bonus);
    expect(bonus).toBe(5);
  });
});

const harvestCodex = [
  { id: '19', name: 'Harvest', ability: 'acuity', base_skill_id: 0 },
] as Skill[];

describe('Harvest (parent 0) on creatures', () => {
  it('saves a parent-0 skill as a sub-skill with no parent id', () => {
    const saved = allocationsToCreatureSkills({ '19': 1 }, harvestCodex);
    expect(saved).toEqual([
      expect.objectContaining({
        id: '19',
        isSubSkill: true,
        baseSkillId: undefined,
      }),
    ]);
  });

  it('loads a proficient parent-0 skill saved at 0 as allocation 1', () => {
    const allocations = creatureSkillsToAllocations(
      [{ id: '19', name: 'Harvest', value: 0, proficient: true }],
      harvestCodex,
    );
    expect(allocations['19']).toBe(1);
  });

  it('stat-block bonus for Harvest matches getCreatureSkillBonus without a saved isSubSkill flag', () => {
    const skillRow: CreatureSkill = {
      id: '19',
      name: 'Harvest',
      value: 1,
      proficient: true,
    };
    const creatureState: CreatureState = {
      ...initialState,
      name: 'Tester',
      abilities: { ...initialState.abilities, acuity: 2 },
      skills: [skillRow],
    };
    const creatureData = {
      id: 'c-harvest',
      name: 'Tester',
      abilities: creatureState.abilities,
      skills: [skillRow],
    } satisfies CreatureData;
    const subNames = buildSubSkillNames(harvestCodex);
    const bonus = getCreatureSkillBonus(
      skillRow,
      creatureState,
      harvestCodex,
      subNames,
      new Map([['Harvest', 'acuity']]),
    );
    const rows = buildSkillRows(creatureData, creatureState.skills, harvestCodex);
    expect(rows[0]?.bonus).toBe(bonus);
    expect(bonus).toBe(1);
  });
});
