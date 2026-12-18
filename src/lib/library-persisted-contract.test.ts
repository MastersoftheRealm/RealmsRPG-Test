import { describe, expect, it } from 'vitest';
import { bodyToColumnar } from '@/lib/library-columnar';
import {
  persistedLibraryBodyShapeError,
  unknownPersistedLibraryKeys,
} from '@/lib/library-persisted-contract';

describe('library-persisted-contract', () => {
  it('allows composition and rejects invented keys on powers', () => {
    expect(
      unknownPersistedLibraryKeys('powers', {
        name: 'Mind Lance',
        parts: [],
        damage: [],
        composition: { variant: 'choice' },
      }),
    ).toEqual([]);
    expect(unknownPersistedLibraryKeys('powers', { injected: true })).toEqual(['injected']);
  });

  it('allows loaded rulesVersion stamps so library round-trips do not 400', () => {
    expect(
      unknownPersistedLibraryKeys('powers', {
        name: 'Mind Lance',
        rulesVersion: 'soc-v1',
        rules_version: 'soc-v1',
      }),
    ).toEqual([]);
  });

  it('accepts an empowered technique body that omits totals', () => {
    const body = {
      name: 'Arc',
      empoweredTechnique: true,
      actionType: 'basic',
      power: { parts: [], damage: [], duration: { type: 'instant', value: 1 } },
      technique: { parts: [], additionalDamage: [] },
    };
    expect(unknownPersistedLibraryKeys('empowered-techniques', body)).toEqual([]);
    expect(persistedLibraryBodyShapeError('empowered-techniques', body)).toBeNull();
  });

  it('allows empowered totals and shield hasShieldDamage', () => {
    expect(
      unknownPersistedLibraryKeys('empowered-techniques', {
        name: 'Arc',
        totals: { energy: 3 },
        power: { parts: [] },
        technique: { parts: [] },
      }),
    ).toEqual([]);
    expect(
      unknownPersistedLibraryKeys('items', {
        name: 'Tower',
        type: 'shield',
        hasShieldDamage: true,
        properties: [],
      }),
    ).toEqual([]);
  });

  it('accepts nonempty CreatureSkill object arrays', () => {
    expect(
      persistedLibraryBodyShapeError('creatures', {
        name: 'Wolf',
        skills: [{ name: 'Athletics', value: 3, proficient: true, baseSkillId: 'athletics' }],
      }),
    ).toBeNull();
    expect(
      persistedLibraryBodyShapeError('creatures', {
        name: 'Wolf',
        skills: ['Athletics'],
      }),
    ).toBeNull();
  });

  it('rejects malformed creature skills without accepting bad proficient types', () => {
    expect(
      persistedLibraryBodyShapeError('creatures', {
        skills: [{ name: 'Athletics', value: 3, proficient: 'yes' }],
      }),
    ).toBe('skills[0].proficient must be a boolean');
  });

  it('allows item properties with boolean ids seen in live data', () => {
    expect(
      persistedLibraryBodyShapeError('items', {
        name: 'Blade',
        properties: [{ id: true, name: 'Weapon Damage', op_1_lvl: 1 }],
      }),
    ).toBeNull();
  });

  it('allows item properties with null ids resolved by name in sync/load', () => {
    expect(
      persistedLibraryBodyShapeError('items', {
        name: 'Blade',
        properties: [{ id: null, name: 'Weapon Damage', op_1_lvl: 1 }],
      }),
    ).toBeNull();
  });

  it('allows full creature creator state keys', () => {
    expect(
      unknownPersistedLibraryKeys('creatures', {
        name: 'Wolf',
        level: 1,
        archetypeType: 'power',
        abilities: {
          strength: 0,
          vitality: 0,
          agility: 0,
          acuity: 0,
          intelligence: 0,
          charisma: 0,
        },
        defenses: {
          might: 0,
          fortitude: 0,
          reflex: 0,
          discernment: 0,
          mentalFortitude: 0,
          resolve: 0,
        },
        enablePowers: true,
        enableTechniques: false,
        enableArmaments: true,
      }),
    ).toEqual([]);
  });

  it('rejects non-array parts', () => {
    expect(persistedLibraryBodyShapeError('powers', { parts: {} })).toBe('parts must be an array');
  });

  it('allows technique legacy reaction and actionTypeSelection keys', () => {
    expect(
      unknownPersistedLibraryKeys('techniques', {
        name: 'Riposte',
        reaction: true,
        actionTypeSelection: 'quick',
        parts: [],
      }),
    ).toEqual([]);
  });

  it('preserves composition through columnar mapping', () => {
    const composition = { enabled: true };
    const { payload } = bodyToColumnar('powers', {
      name: 'Stored',
      parts: [],
      damage: [],
      composition,
    });
    expect(payload.composition).toEqual(composition);
  });
});

describe('library metadata-only PATCH preservation', () => {
  it('retains composition when rebuilding from a stored item plus a name patch', () => {
    const stored = bodyToColumnar('powers', {
      name: 'Before',
      parts: [{ id: 1, name: 'Part' }],
      damage: [],
      composition: { choice: true },
    });
    const existingItem = {
      id: 'p1',
      docId: 'p1',
      name: 'Before',
      parts: [{ id: 1, name: 'Part' }],
      damage: [],
      composition: { choice: true },
      _source: 'user',
    };
    const merged = { ...existingItem, name: 'After' };
    const { payload, scalars } = bodyToColumnar('powers', merged);
    expect(scalars.name).toBe('After');
    expect(payload.composition).toEqual(stored.payload.composition);
    expect(payload.parts).toHaveLength(1);
  });
});
