import { describe, expect, it } from 'vitest';
import { DEFAULT_ABILITIES } from '@/types';
import { CHARACTER_STARTING_CURRENCY } from '@/lib/game/constants';
import { DEFAULT_DEFENSE_SKILLS } from '@/types';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import {
  buildGuidedCharacterPayload,
  computeGuidedRequiredTrainingSpent,
} from '@/lib/guided-creator/build-character';
import { PART_IDS } from '@/lib/id-constants';
import { snapshotParts } from '@/lib/calculators/power-composition.fixture';
import { CHARACTER_DEFAULT_NAME } from '@/lib/character/character-name-limit';
import { cleanForSave } from '@/lib/data-enrichment';
import {
  buildEquipmentCatalogRows,
  catalogRowForRef,
} from '@/lib/guided-creator/equipment-catalog-rows';
import { resolveCatalogRowUnitCost } from '@/lib/guided-creator/equipment-currency';
import { inventoryRowCasSnapshot } from '@/lib/character/inventory-patch';
import { calculateAllStats } from '@/lib/game/calculations';
import { calculateProficiencyTP } from '@/lib/proficiencies';
import type { CoreRulesMap } from '@/types/core-rules';
import type { Character } from '@/types';
import type { Item } from '@/types/equipment';
import type { LibraryItem, LibraryPower } from '@/types/library';
import type { CodexEquipmentItem, CodexItemProperty, CodexPowerPart } from '@/types/codex';

function minimalDraft(overrides: Partial<GuidedDraft> = {}): GuidedDraft {
  return {
    creatorEntryMode: 'guided',
    pathLayer: 'l1',
    archetypePathId: '1',
    archetypeType: 'martial',
    pow_abil: null,
    mart_abil: 'strength',
    speciesId: null,
    speciesName: null,
    speciesMixed: false,
    mixedSpeciesIds: null,
    mixedSpeciesNames: null,
    selectedSpeciesSkillIds: [],
    selectedSpeciesTraits: [],
    selectedFlawSpeciesId: null,
    selectedSize: null,
    selectedSpeciesTraitChoices: {},
    selectedAncestryTraitIds: [],
    selectedCharacteristicId: null,
    selectedFlawId: null,
    abilities: { ...DEFAULT_ABILITIES, strength: 2, vitality: 1 },
    abilitiesMode: 'recommended',
    skills: {},
    defenseVals: { ...DEFAULT_DEFENSE_SKILLS },
    skillAbilities: {},
    declinedPathSkillIds: [],
    archetypeFeatIds: [],
    characterFeatIds: [],
    equipmentPhase: 'weapon',
    powersPhase: 'innate',
    loadoutWeapons: [{ id: 'w1', quantity: 1 }],
    loadoutArmor: [],
    armaments: [{ id: 'w1', quantity: 1 }],
    equipment: [],
    currency: CHARACTER_STARTING_CURRENCY,
    unarmedProwess: 0,
    powerIds: [],
    innatePowerIds: [],
    techniqueIds: [],
    name: 'Test Hero',
    age: '',
    heightCm: null,
    weightKg: null,
    appearanceNotes: '',
    description: '',
    portraitUrl: null,
    hpAllocated: 3,
    energyAllocated: 2,
    ...overrides,
  };
}

describe('buildGuidedCharacterPayload', () => {
  it('persists required proficiencies from armament properties and power parts', () => {
    const officialItems: LibraryItem[] = [
      {
        id: 'w1',
        docId: 'w1',
        name: 'Greataxe',
        type: 'weapon',
        properties: [{ id: 10, name: 'Heavy', op_1_lvl: 0 }],
      },
    ];
    const officialPowers: LibraryPower[] = [
      {
        id: 'p1',
        docId: 'p1',
        name: 'Firebolt',
        parts: [{ id: 20, name: 'Damage', op_1_lvl: 1 }],
        damage: [{ type: 'fire', amount: 1, size: 6 }],
      },
    ];

    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        archetypeType: 'power',
        pow_abil: 'intelligence',
        mart_abil: null,
        powerIds: ['p1'],
        loadoutWeapons: [{ id: 'w1', quantity: 1 }],
        armaments: [{ id: 'w1', quantity: 1 }],
      }),
      {
        officialItems,
        officialPowers,
        itemPropertiesDb: [
          { id: 10, name: 'Heavy', base_tp: 2, op_1_tp: 0 } as unknown as CodexItemProperty,
        ],
        powerPartsDb: [
          {
            id: 20,
            name: 'Damage',
            base_tp: 1,
            op_1_tp: 1,
            op_2_tp: 0,
            op_3_tp: 0,
          } as unknown as CodexPowerPart,
        ],
      },
    );

    expect(payload.status).toBe('complete');
    expect(payload.currentHealth).toBeDefined();
    expect(payload.currentEnergy).toBeDefined();
    expect(payload.proficiencies?.length).toBeGreaterThan(0);

    const kinds = new Set((payload.proficiencies ?? []).map((p) => p.kind));
    expect(kinds.has('item_property')).toBe(true);
    expect(kinds.has('power_part')).toBe(true);

    const totalTp = (payload.proficiencies ?? []).reduce(
      (sum, p) => sum + calculateProficiencyTP(p),
      0,
    );
    expect(totalTp).toBeGreaterThan(0);

    // Lean power refs keep library names (parts stay off the save shape until cleanForSave).
    expect(payload.powers?.[0]).toMatchObject({ id: 'p1', name: 'Firebolt' });
    expect(payload.equipment?.weapons?.[0]).toMatchObject({
      id: 'w1',
      name: 'Greataxe',
      equipped: true,
    });

    const lean = cleanForSave(payload as Character);
    expect(lean.proficiencies?.length).toBe(payload.proficiencies?.length);
    expect(lean.powers?.[0]).toMatchObject({ id: 'p1', name: 'Firebolt', innate: false });
    expect((lean.powers?.[0] as { parts?: unknown | undefined })?.parts).toBeUndefined();
  });

  it('resolves user-library weapon names by docId when saving', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        loadoutWeapons: [{ id: 'user-weapon-uuid', quantity: 1 }],
        armaments: [{ id: 'stale-official-id', quantity: 1 }],
      }),
      {
        officialItems: [
          {
            id: 'user-row',
            docId: 'user-weapon-uuid',
            name: 'Homebrew Blade',
            type: 'weapon',
            properties: [],
            description: 'A custom sword.',
          },
        ],
      },
    );

    expect(payload.equipment?.weapons?.[0]).toMatchObject({
      id: 'user-weapon-uuid',
      name: 'Homebrew Blade',
    });
  });

  it('resolves user-library power names by docId when saving', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        powerIds: ['user-power-uuid'],
        innatePowerIds: [],
      }),
      {
        officialPowers: [
          {
            id: 'user-row',
            docId: 'user-power-uuid',
            name: 'Homebrew Bolt',
            parts: [],
          },
        ],
      },
    );

    expect(payload.powers?.[0]).toMatchObject({
      id: 'user-power-uuid',
      name: 'Homebrew Bolt',
    });
  });

  it('returns empty proficiencies when loadout has no TP-costing parts/properties', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({ loadoutWeapons: [], armaments: [] }),
      {
        officialItems: [],
        officialPowers: [],
      },
    );
    expect(payload.proficiencies).toEqual([]);
  });

  it('hides the opposite Library tab for power-only and martial-only', () => {
    const powerPayload = buildGuidedCharacterPayload(
      minimalDraft({ archetypeType: 'power', pow_abil: 'intelligence', mart_abil: null }),
      {},
    );
    expect(powerPayload.libraryTabVisibility).toEqual({ techniques: false });

    const martialPayload = buildGuidedCharacterPayload(
      minimalDraft({ archetypeType: 'martial' }),
      {},
    );
    expect(martialPayload.libraryTabVisibility).toEqual({ powers: false });

    const hybridPayload = buildGuidedCharacterPayload(
      minimalDraft({
        archetypeType: 'powered-martial',
        pow_abil: 'intelligence',
        mart_abil: 'strength',
      }),
      {},
    );
    expect(hybridPayload.libraryTabVisibility).toBeUndefined();

    const lean = cleanForSave(powerPayload as Character);
    expect(lean.libraryTabVisibility).toEqual({ techniques: false });
  });

  it('omits archetypePathId and uses type-id archetype when no path', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        pathLayer: 'l3',
        archetypePathId: null,
        archetypeType: 'power',
        pow_abil: 'intelligence',
        mart_abil: null,
      }),
      {},
    );
    expect(payload.creationMode).toBeUndefined();
    expect(payload.archetypePathId).toBeUndefined();
    expect(payload.archetype).toEqual({ id: 'power', type: 'power' });
    expect(payload.pow_abil).toBe('intelligence');
  });

  it('does not persist creatorEntryMode (session-only chooser flag)', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        creatorEntryMode: 'custom',
        pathLayer: 'l3',
        archetypePathId: null,
        archetypeType: 'martial',
        mart_abil: 'strength',
      }),
      {},
    );
    expect((payload as Record<string, unknown>).creatorEntryMode).toBeUndefined();
    const lean = cleanForSave(payload as Character);
    expect((lean as Record<string, unknown>).creatorEntryMode).toBeUndefined();
  });

  it('stores ancestry picks only in selectedTraits (not species traits)', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        speciesId: 'sp1',
        speciesName: 'Elf',
        selectedAncestryTraitIds: ['anc-1', 'anc-1', 'anc-2'],
        selectedCharacteristicId: 'char-1',
        selectedFlawId: 'flaw-1',
      }),
      {
        species: {
          id: 'sp1',
          name: 'Elf',
          species_traits: ['species-trait-a', 'species-trait-b'],
          skills: [],
        } as never,
      },
    );

    expect(payload.ancestry?.selectedTraits).toEqual(['anc-1', 'anc-2']);
    expect(payload.ancestry?.selectedTraits).not.toContain('species-trait-a');
    expect(payload.ancestry?.selectedCharacteristic).toBe('char-1');
    expect(payload.ancestry?.selectedFlaw).toBe('flaw-1');
  });

  it('persists mixed species ancestry fields on save', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        speciesId: 'mixed:elf+dwarf',
        speciesName: 'Elf / Dwarf',
        speciesMixed: true,
        mixedSpeciesIds: ['elf', 'dwarf'],
        mixedSpeciesNames: ['Elf', 'Dwarf'],
        selectedSpeciesTraits: ['st-a', 'st-b'],
        selectedSpeciesSkillIds: ['sk1', 'sk2'],
        selectedFlawSpeciesId: 'elf',
        selectedSize: 'medium',
      }),
      {
        species: null,
        speciesA: { id: 'elf', name: 'Elf', ave_height: 170, ave_weight: 70 } as never,
        speciesB: { id: 'dwarf', name: 'Dwarf', ave_height: 130, ave_weight: 60 } as never,
      },
    );

    expect(payload.ancestry?.mixed).toBe(true);
    expect(payload.ancestry?.speciesIds).toEqual(['elf', 'dwarf']);
    expect(payload.ancestry?.selectedSpeciesTraits).toEqual(['st-a', 'st-b']);
    expect(payload.ancestry?.selectedSpeciesSkillIds).toEqual(['sk1', 'sk2']);
    expect(payload.ancestry?.mixedPhysical).toBeTruthy();
  });

  it('dedupes power and feat ids on save', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        innatePowerIds: ['p1', 'P1'],
        powerIds: ['p1', 'p2', 'p2'],
        techniqueIds: ['t1', 'T1', 't2'],
        archetypeFeatIds: ['feat-a', 'Feat-A', 'feat-b'],
        characterFeatIds: ['feat-c', 'feat-c'],
      }),
      {
        officialPowers: [
          { id: 'p1', docId: 'p1', name: 'Bolt', parts: [] },
          { id: 'p2', docId: 'p2', name: 'Shield', parts: [] },
        ],
        officialTechniques: [
          { id: 't1', docId: 't1', name: 'Slash', parts: [] },
          { id: 't2', docId: 't2', name: 'Parry', parts: [] },
        ],
        codexFeats: [
          { id: 'feat-a', name: 'Weapon Focus' },
          { id: 'feat-b', name: 'Toughness' },
          { id: 'feat-c', name: 'Lucky' },
        ],
      },
    );

    expect(payload.powers?.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(payload.techniques?.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(payload.archetypeFeats?.map((f) => f.id)).toEqual(['feat-a', 'feat-b']);
    expect(payload.feats?.map((f) => f.id)).toEqual(['feat-c']);
  });

  it('resolves archetype and character feat names from codex', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        archetypeFeatIds: ['feat-a', 'feat-b'],
        characterFeatIds: ['feat-c'],
      }),
      {
        codexFeats: [
          { id: 'feat-a', name: 'Weapon Focus' },
          { id: 'feat-b', name: 'Toughness' },
          { id: 'feat-c', name: 'Lucky' },
        ],
      },
    );

    expect(payload.archetypeFeats).toEqual([
      { id: 'feat-a', name: 'Weapon Focus' },
      { id: 'feat-b', name: 'Toughness' },
    ]);
    expect(payload.feats).toEqual([{ id: 'feat-c', name: 'Lucky' }]);

    const lean = cleanForSave(payload as Character);
    expect(lean.archetypeFeats?.[0]).toMatchObject({ id: 'feat-a', name: 'Weapon Focus' });
    expect(lean.feats?.[0]).toMatchObject({ id: 'feat-c', name: 'Lucky' });
  });

  it('auto-equips starter gear with a single armor piece by DR', () => {
    const officialItems: LibraryItem[] = [
      { id: 'w1', docId: 'w1', name: 'Sword', type: 'weapon', properties: [] },
      {
        id: 'a-light',
        docId: 'a-light',
        name: 'Leather',
        type: 'armor',
        armorValue: 1,
        properties: [],
      },
      {
        id: 'a-heavy',
        docId: 'a-heavy',
        name: 'Plate',
        type: 'armor',
        armorValue: 4,
        properties: [],
      },
      { id: 's1', docId: 's1', name: 'Buckler', type: 'shield', properties: [] },
    ];

    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        loadoutWeapons: [{ id: 'w1', quantity: 1 }],
        loadoutArmor: [
          { id: 'a-light', quantity: 1 },
          { id: 'a-heavy', quantity: 1 },
        ],
        armaments: [
          { id: 'w1', quantity: 1 },
          { id: 'a-light', quantity: 1 },
          { id: 'a-heavy', quantity: 1 },
        ],
        equipment: [{ id: 's1', quantity: 1 }],
      }),
      { officialItems },
    );

    expect(payload.equipment?.weapons?.[0]?.equipped).toBe(true);
    expect(payload.equipment?.shields?.[0]?.equipped).toBe(true);
    expect(Array.isArray(payload.equipment?.armor)).toBe(true);
    const armorRows = payload.equipment!.armor as Item[];
    expect(armorRows.filter((a) => a.equipped).length).toBe(1);
    expect(armorRows.find((a) => a.id === 'a-heavy')?.equipped).toBe(true);
    expect(armorRows.find((a) => a.id === 'a-light')?.equipped).toBe(false);
  });

  it('clamps negative remaining Currency to 0 on save', () => {
    const payload = buildGuidedCharacterPayload(minimalDraft({ currency: -40 }), {});
    expect(payload.currency).toBe(0);
  });

  it('persists explicit skill ability choice and allocated defenseVals', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        abilities: { ...DEFAULT_ABILITIES, agility: 3, intelligence: 0 },
        skills: { '30': 0 },
        skillAbilities: { '30': 'intelligence' },
        defenseVals: { ...DEFAULT_DEFENSE_SKILLS, reflex: 1 },
      }),
      {
        codexSkills: [
          { id: '30', name: 'Lockpick', ability: 'Agility,Intelligence', category: 'mental' },
        ],
      },
    );
    const rows = payload.skills as unknown as Array<{
      id?: string | undefined;
      ability?: string | undefined;
    }>;
    expect(rows.find((s) => s.id === '30')?.ability).toBe('intelligence');
    expect(payload.defenseVals).toEqual({ ...DEFAULT_DEFENSE_SKILLS, reflex: 1 });
  });

  it('persists the highest linked skill ability so the sheet matches the creator', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        abilities: { ...DEFAULT_ABILITIES, agility: 0, intelligence: 3 },
        skills: { '30': 0 },
      }),
      {
        codexSkills: [
          { id: '30', name: 'Lockpick', ability: 'Agility,Intelligence', category: 'mental' },
        ],
      },
    );
    const rows = payload.skills as unknown as Array<{
      id?: string | undefined;
      ability?: string | undefined;
    }>;
    expect(rows.find((s) => s.id === '30')?.ability).toBe('intelligence');
  });

  it('honours path power_prof_start / martial_prof_start instead of type defaults', () => {
    const payload = buildGuidedCharacterPayload(minimalDraft({ archetypeType: 'power' }), {
      archetype: {
        id: '1',
        name: 'Arcanist',
        type: 'power',
        power_prof_start: 3,
        martial_prof_start: 0,
      },
    });
    expect(payload.pow_prof).toBe(3);
    expect(payload.mart_prof).toBe(0);
    expect(payload.archetype).toMatchObject({
      id: '1',
      type: 'power',
      power_prof_start: 3,
      martial_prof_start: 0,
    });
  });

  it('persists free-text age from reveal draft (86e3jw2mg)', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({ age: "Doesn't age, timeless body" }),
      {},
    );
    expect(payload.age).toBe("Doesn't age, timeless body");
  });

  it('maps reveal identity fields to age, appearance, and backstory (not merged appearance)', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        age: '25',
        appearanceNotes: 'Green eyes.',
        description: 'Raised in the marshes.',
      }),
      {},
    );

    expect(payload.age).toBe('25');
    expect(payload.appearance).toBe('Green eyes.');
    expect(payload.backstory).toBe('Raised in the marshes.');
    expect(payload.description).toBeUndefined();
    expect(payload.appearance).not.toContain('Age:');
  });
});

describe('buildGuidedEquippedInventory catalog cost (creator codex gear)', () => {
  const sharpProperty = {
    id: 1,
    name: 'Sharp',
    base_c: 2,
    base_ip: 2,
    op_1_c: 0,
    op_1_ip: 0,
    base_tp: 4,
  } as unknown as CodexItemProperty;

  const ctx = {
    officialItems: [
      {
        id: 'axe',
        docId: 'axe',
        name: 'Battleaxe',
        type: 'weapon',
        properties: [{ id: 1, name: 'Sharp', op_1_lvl: 0 }],
      } as LibraryItem,
    ],
    codexEquipment: [
      {
        id: '2',
        name: 'Bag',
        type: 'equipment',
        currency: 6,
        gold_cost: 6,
        description: '',
        properties: [],
      } as CodexEquipmentItem,
    ],
    itemPropertiesDb: [sharpProperty],
  };

  it('stamps catalog unit cost through cleanForSave and relational create CAS snapshot', () => {
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        loadoutWeapons: [{ id: 'axe', quantity: 1 }],
        armaments: [{ id: 'axe', quantity: 1 }],
        equipment: [{ id: '2', quantity: 1 }],
      }),
      ctx,
    );

    expect(payload.equipment?.items?.[0]).toMatchObject({ id: '2', name: 'Bag', cost: 6 });

    const catalog = buildEquipmentCatalogRows(
      ctx.officialItems,
      ctx.codexEquipment,
      ctx.itemPropertiesDb,
    );
    const axeCost = resolveCatalogRowUnitCost(
      catalogRowForRef('axe', catalog),
      ctx.itemPropertiesDb,
    );
    expect(payload.equipment?.weapons?.[0]?.cost).toBe(axeCost);
    expect(axeCost).toBeGreaterThan(0);

    const lean = cleanForSave(payload as Character);
    expect(lean.equipment?.items?.[0]).toMatchObject({ id: '2', name: 'Bag', cost: 6 });

    const cas = inventoryRowCasSnapshot(
      lean.equipment!.items![0] as unknown as Record<string, unknown>,
      'items',
    );
    expect(cas.cost).toBe(6);
  });
});

describe('computeGuidedRequiredTrainingSpent (86e3krpzp)', () => {
  const range = snapshotParts([PART_IDS.POWER_RANGE])[0]!;

  it('charges repeated Power Range once across two powers', () => {
    const draft = minimalDraft({
      powerIds: ['power-a', 'power-b'],
      innatePowerIds: [],
      techniqueIds: [],
    });
    const officialPowers: LibraryPower[] = [
      {
        id: 'power-a',
        docId: 'power-a',
        name: 'Power A',
        parts: [{ id: Number(range.id), name: range.name, op_1_lvl: 0 }],
      },
      {
        id: 'power-b',
        docId: 'power-b',
        name: 'Power B',
        parts: [{ id: Number(range.id), name: range.name, op_1_lvl: 1 }],
      },
    ];
    const spent = computeGuidedRequiredTrainingSpent(draft, {
      officialPowers,
      powerPartsDb: [range],
    });
    const baseOnly = computeGuidedRequiredTrainingSpent(
      minimalDraft({ powerIds: ['power-a'], innatePowerIds: [], techniqueIds: [] }),
      {
        officialPowers: [officialPowers[0]!],
        powerPartsDb: [range],
      },
    );
    const doubledBase = computeGuidedRequiredTrainingSpent(
      minimalDraft({
        powerIds: ['power-a', 'power-c'],
        innatePowerIds: [],
        techniqueIds: [],
      }),
      {
        officialPowers: [
          officialPowers[0]!,
          {
            id: 'power-c',
            docId: 'power-c',
            name: 'Power C',
            parts: [{ id: Number(range.id), name: range.name, op_1_lvl: 0 }],
          },
        ],
        powerPartsDb: [range],
      },
    );
    expect(range.base_tp).toBe(0.5);
    expect(range.op_1_tp).toBe(0.5);
    expect(baseOnly).toBe(1);
    expect(doubledBase).toBe(baseOnly);
    expect(spent).toBe(2);
  });

  it('registers Range and damage on a plain official power', () => {
    const damage = snapshotParts([PART_IDS.ELEMENTAL_DAMAGE])[0]!;
    const spent = computeGuidedRequiredTrainingSpent(
      minimalDraft({ powerIds: ['bolt'], innatePowerIds: [], techniqueIds: [] }),
      {
        officialPowers: [
          {
            id: 'bolt',
            docId: 'bolt',
            name: 'Bolt',
            parts: [],
            actionType: 'basic',
            range: { steps: 1 },
            damage: [{ type: 'fire', amount: 1, size: 6 }],
          },
        ],
        powerPartsDb: [range, damage],
      },
    );
    const payload = buildGuidedCharacterPayload(
      minimalDraft({
        archetypeType: 'power',
        pow_abil: 'intelligence',
        mart_abil: null,
        powerIds: ['bolt'],
        innatePowerIds: [],
        techniqueIds: [],
        loadoutWeapons: [],
        armaments: [],
      }),
      {
        officialPowers: [
          {
            id: 'bolt',
            docId: 'bolt',
            name: 'Bolt',
            parts: [],
            actionType: 'basic',
            range: { steps: 1 },
            damage: [{ type: 'fire', amount: 1, size: 6 }],
          },
        ],
        powerPartsDb: [range, damage],
      },
    );
    const names = (payload.proficiencies ?? []).map((prof) => prof.name).sort();
    expect(names).toEqual(['Elemental Damage', 'Power Range']);
    expect(spent).toBeGreaterThan(0);
  });

  it('health.max uses core_rules baseHealth on create and cleanForSave (86e1wp5vc)', () => {
    const rules = { PROGRESSION_PLAYER: { baseHealth: 10 } } as Partial<CoreRulesMap>;
    const emptyCtx = {
      officialItems: [],
      officialPowers: [],
      officialTechniques: [],
      codexSkills: [],
      codexFeats: [],
      codexEquipment: [],
      powerPartsDb: [],
      techniquePartsDb: [],
      itemPropertiesDb: [],
      rules,
    };
    const payload = buildGuidedCharacterPayload(minimalDraft(), emptyCtx);
    const stats = calculateAllStats(payload as Character, rules);
    expect(payload.health?.max).toBe(stats.maxHealth);
    expect(payload.currentHealth).toBe(stats.maxHealth);

    const lean = cleanForSave(payload as Character, rules);
    expect(lean.health?.max).toBe(stats.maxHealth);
    expect(lean.health?.max).toBe(14);
  });

  it('defaults a blank draft name to Unnamed on save', () => {
    const payload = buildGuidedCharacterPayload(minimalDraft({ name: '   ' }), {});
    expect(payload.name).toBe(CHARACTER_DEFAULT_NAME);
  });
});
