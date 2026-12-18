import { describe, expect, it } from 'vitest';
import type { LibraryPower } from '@/types/library';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { PART_IDS } from '@/lib/id-constants';
import { snapshotParts } from '@/rules/__fixtures__/power-composition.fixture';
import {
  computeGuidedRequiredTrainingSpent,
  computeGuidedTrainingPointsBudgetSpent,
} from '@/lib/guided-creator/build-character';
import {
  computeGuidedLoadoutTpSummary,
  guidedLoadoutTrainingPointsOverspendMessage,
} from '@/lib/guided-creator/loadout-tp';
import type { LibraryTechnique } from '@/types/library';
import type { TechniquePart } from '@/hooks/codex-types';

function minimalDraft(overrides: Partial<GuidedDraft> = {}): GuidedDraft {
  return {
    creatorEntryMode: 'guided',
    pathLayer: 'l1',
    archetypePathId: '1',
    archetypeType: 'power',
    pow_abil: 'intelligence',
    mart_abil: null,
    speciesId: null,
    speciesName: null,
    speciesMixed: false,
    mixedSpeciesIds: null,
    mixedSpeciesNames: null,
    selectedSpeciesSkillIds: [],
    selectedSpeciesTraitIds: [],
    selectedFlawSpeciesId: null,
    selectedSize: null,
    selectedSpeciesTraitChoices: {},
    selectedAncestryTraitIds: [],
    selectedCharacteristicId: null,
    selectedFlawId: null,
    abilities: { strength: 0, vitality: 0, agility: 0, intelligence: 2, awareness: 0, presence: 0 },
    abilitiesMode: 'recommended',
    skills: {},
    defenseVals: { armor: 0, guard: 0, evasion: 0, mental: 0, physical: 0 },
    skillAbilities: {},
    declinedPathSkillIds: [],
    archetypeFeatIds: [],
    characterFeatIds: [],
    equipmentPhase: 'weapon',
    loadoutWeapons: [],
    loadoutArmor: [],
    equipment: [],
    unarmedProwess: 0,
    powerIds: [],
    innatePowerIds: [],
    techniqueIds: [],
    powersPhase: 'powers',
    hpAllocated: 0,
    energyAllocated: 0,
    ...overrides,
  } as GuidedDraft;
}

describe('loadout Weapons budget spent', () => {
  it('uses the deduped pool counter so pre-seeded techniques lower remaining TP', () => {
    const techniquePart: TechniquePart = {
      id: 'martial-strike',
      name: 'Martial Strike',
      description: '',
      category: 'martial',
      base_tp: 4,
      op_1_tp: 0,
      op_2_tp: 0,
      op_3_tp: 0,
      base_en: 0,
      op_1_en: 0,
      op_2_en: 0,
      op_3_en: 0,
      percentage: false,
    };
    const draft = minimalDraft({
      techniqueIds: ['swift-strike'],
      loadoutWeapons: [],
      armaments: [],
    });
    const officialTechniques: LibraryTechnique[] = [
      {
        id: 'swift-strike',
        docId: 'swift-strike',
        name: 'Swift Strike',
        parts: [{ id: Number(techniquePart.id), name: techniquePart.name, op_1_lvl: 0 }],
      },
    ];
    const ctx = {
      officialTechniques,
      techniquePartsDb: [techniquePart],
    };
    const gearOnly = computeGuidedLoadoutTpSummary(draft, [], [], [], undefined).spent;
    const poolSpent = computeGuidedTrainingPointsBudgetSpent(draft, ctx, gearOnly, () => 0);
    expect(gearOnly).toBe(0);
    expect(poolSpent).toBeGreaterThan(0);
    expect(poolSpent).toBe(computeGuidedRequiredTrainingSpent(draft, ctx));
  });
});

describe('computeGuidedTrainingPointsBudgetSpent', () => {
  it('matches deduped proficiency spend when catalog chip TP sums higher', () => {
    const range = snapshotParts([PART_IDS.POWER_RANGE])[0]!;
    const draft = minimalDraft({
      powerIds: ['elemental-burst', 'mend-beast'],
      innatePowerIds: [],
      techniqueIds: [],
    });
    const officialPowers: LibraryPower[] = [
      {
        id: 'elemental-burst',
        docId: 'elemental-burst',
        name: 'Elemental Burst',
        parts: [{ id: Number(range.id), name: range.name, op_1_lvl: 0 }],
      },
      {
        id: 'mend-beast',
        docId: 'mend-beast',
        name: 'Mend Beast',
        parts: [{ id: Number(range.id), name: range.name, op_1_lvl: 1 }],
      },
    ];
    const ctx = {
      officialPowers,
      powerPartsDb: [range],
    };
    const listedTpById: Record<string, number> = {
      'elemental-burst': 14,
      'mend-beast': 13,
    };
    const tpCostOf = (id: string) => listedTpById[id] ?? 0;

    const deduped = computeGuidedRequiredTrainingSpent(draft, ctx);
    expect(deduped).toBe(2);

    const poolSpent = computeGuidedTrainingPointsBudgetSpent(draft, ctx, 0, tpCostOf);
    expect(poolSpent).toBe(deduped);

    const warning = guidedLoadoutTrainingPointsOverspendMessage(poolSpent, 25);
    expect(warning).toBeNull();
  });

  it('does not double-count budget display when the same id is on power and innate lists', () => {
    const range = snapshotParts([PART_IDS.POWER_RANGE])[0]!;
    const draft = minimalDraft({
      powerIds: ['dup-power'],
      innatePowerIds: ['dup-power'],
      techniqueIds: [],
    });
    const officialPowers: LibraryPower[] = [
      {
        id: 'dup-power',
        docId: 'dup-power',
        name: 'Dup',
        parts: [{ id: Number(range.id), name: range.name, op_1_lvl: 0 }],
      },
    ];
    const ctx = { officialPowers, powerPartsDb: [range] };
    const tpCostOf = () => 14;

    const deduped = computeGuidedRequiredTrainingSpent(draft, ctx);
    const poolSpent = computeGuidedTrainingPointsBudgetSpent(draft, ctx, 0, tpCostOf);
    expect(poolSpent).toBe(deduped);
    expect(poolSpent).toBe(1);
  });
});
