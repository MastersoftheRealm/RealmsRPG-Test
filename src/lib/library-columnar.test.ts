import { describe, expect, it } from 'vitest';
import { mapCodexSpecies } from '@/lib/codex/row-map';
import {
  bodyToColumnar,
  bodyToColumnarSpecies,
  columnarViewSelect,
  rowToItem,
  rowToItemSpecies,
  toDbRow,
} from './library-columnar';

/** Simulates POST/PATCH body → DB row → GET response for library API routes. */
function apiRoundTrip(
  type: 'powers' | 'techniques' | 'empowered-techniques' | 'items',
  body: Record<string, unknown>,
  source: 'official' | 'user' = 'user',
): Record<string, unknown> {
  const { scalars, payload } = bodyToColumnar(type, body);
  const dbRow = toDbRow({
    id: 'test-id-1',
    ...scalars,
    payload,
    created_at: '2026-05-16T00:00:00.000Z',
    updated_at: '2026-05-16T00:00:00.000Z',
  });
  return rowToItem(type, dbRow, source);
}

describe('library-columnar API round-trip — techniques', () => {
  it('stores attackMode in payload and derives the Attack label on read (Weapon)', () => {
    const body = {
      name: 'Whirlwind Cut',
      description: 'A spinning strike.',
      actionType: 'basic',
      isReaction: false,
      attackMode: 'weapon',
      parts: [
        { id: 12, name: 'Expose', op_1_lvl: 0 },
        { id: 7, name: 'Add Weapon to Technique', op_1_lvl: 0 },
      ],
      damage: [],
    };

    const { scalars, payload } = bodyToColumnar('techniques', body);

    expect(scalars.weaponName).toBeUndefined();
    expect(payload.weaponName).toBeUndefined();
    expect(payload.attackMode).toBe('weapon');
    expect(payload.parts).toHaveLength(2);

    const loaded = apiRoundTrip('techniques', body);

    expect(loaded.attackMode).toBe('weapon');
    expect(loaded.weaponName).toBe('Weapon');
    expect(loaded.parts).toHaveLength(2);
  });

  it('shows No Attack for the No Attack mechanic and Unarmed otherwise', () => {
    const noAttack = apiRoundTrip('techniques', {
      name: 'Restrained Strike',
      attackMode: 'none',
      parts: [{ id: 415, name: 'No Attack', op_1_lvl: 0 }],
      damage: [],
    });
    expect(noAttack.attackMode).toBe('none');
    expect(noAttack.weaponName).toBe('No Attack');

    const unarmed = apiRoundTrip('techniques', {
      name: 'Palm Strike',
      attackMode: 'unarmed',
      parts: [],
      damage: [],
    });
    expect(unarmed.attackMode).toBe('unarmed');
    expect(unarmed.weaponName).toBe('Unarmed');
  });

  it('derives attack mode for legacy rows (weapon part → Weapon)', () => {
    const row = {
      id: 'tech-official-1',
      name: 'Official Slash',
      action_type: 'basic',
      payload: {
        parts: [{ id: 7, name: 'Add Weapon Attack', op_1_lvl: 1 }],
        actionType: 'basic',
      },
    };

    const loaded = rowToItem('techniques', row, 'official');

    expect(loaded.attackMode).toBe('weapon');
    expect(loaded.weaponName).toBe('Weapon');
    expect((loaded.parts as unknown[]).length).toBe(1);
  });

  it('merges promoted range/damage columns over payload fragments', () => {
    const row = {
      id: 'tech-2',
      name: 'Lunge',
      range_steps: 2,
      damage: [{ amount: 1, size: 8 }],
      payload: {
        range: { steps: 0 },
        damage: [],
        parts: [],
      },
    };

    const loaded = rowToItem('techniques', row, 'user');

    expect((loaded.range as { steps?: number | undefined }).steps).toBe(2);
    expect(loaded.damage).toEqual([{ amount: 1, size: 8 }]);
  });

  it('prefers payload damage when promoted column is an empty array', () => {
    const row = {
      id: 'tech-payload-dmg',
      name: 'Stored Strike',
      damage: [],
      payload: {
        parts: [],
        damage: [{ amount: 2, size: 6, type: 'slashing' }],
      },
    };

    const loaded = rowToItem('techniques', row, 'official');

    expect(loaded.damage).toEqual([{ amount: 2, size: 6, type: 'slashing' }]);
  });
});

describe('library-columnar API round-trip — empowered techniques', () => {
  it('stores the attack mode label and keeps nested structures in payload', () => {
    const body = {
      name: 'Arc Lance',
      empoweredTechnique: true,
      actionType: 'quick',
      isReaction: false,
      attackMode: 'weapon',
      power: {
        addWeaponPowerPart: { id: 369, name: 'Add Weapon to Power', op_1_lvl: 0 },
        range: { steps: 3 },
        damage: [{ amount: 2, size: 6, type: 'fire' }],
        parts: [],
        autoMechanics: [],
      },
      technique: {
        parts: [{ id: 99, name: 'Custom Part', op_1_lvl: 0 }],
        additionalDamage: [{ amount: 1, size: 6 }],
      },
    };

    const { scalars, payload } = bodyToColumnar('empowered-techniques', body);

    expect(scalars.weaponName).toBeUndefined();
    expect(scalars.rangeSteps).toBe(3);
    expect(payload.attackMode).toBe('weapon');
    expect(payload.technique).toBeDefined();

    const loaded = apiRoundTrip('empowered-techniques', body);

    expect(loaded.attackMode).toBe('weapon');
    expect(loaded.weaponName).toBe('Weapon');
    expect((loaded.power as { range?: { steps?: number | undefined } }).range?.steps).toBe(3);
    expect((loaded.technique as { parts?: unknown[] | undefined }).parts).toHaveLength(1);
  });

  it('derives Weapon for legacy empowered rows carrying power.addWeapon', () => {
    const row = {
      id: 'emp-legacy',
      name: 'Stored Empowered',
      payload: {
        empoweredTechnique: true,
        power: {
          addWeapon: { id: 'existing-id', name: 'Payload Pike' },
          range: { steps: 1 },
        },
        technique: { parts: [] },
      },
    };

    const loaded = rowToItem('empowered-techniques', row, 'official');

    expect(loaded.attackMode).toBe('weapon');
    expect(loaded.weaponName).toBe('Weapon');
  });

  it('derives Weapon from the Add Weapon to Power part (official migration path)', () => {
    const row = {
      id: 'emp-migrate',
      name: 'Old Official Empowered',
      payload: {
        empoweredTechnique: true,
        power: {
          range: { steps: 0 },
          parts: [{ id: 369, name: 'Add Weapon to Power', op_1_lvl: 2 }],
        },
        technique: { parts: [] },
      },
    };

    const loaded = rowToItem('empowered-techniques', row, 'official');

    expect(loaded.attackMode).toBe('weapon');
    expect(loaded.weaponName).toBe('Weapon');
    expect(
      (loaded.power as { parts?: Array<{ name?: string | undefined }> }).parts?.[0]?.name,
    ).toBe('Add Weapon to Power');
  });

  it('derives Weapon from technique Add Weapon autoMechanic (cheaper-EN path)', () => {
    const loaded = apiRoundTrip('empowered-techniques', {
      name: 'Cheap Weapon Empowered',
      empoweredTechnique: true,
      attackMode: 'weapon',
      power: { range: { steps: 0 }, parts: [], autoMechanics: [] },
      technique: {
        parts: [],
        autoMechanics: [{ id: 7, name: 'Add Weapon to Technique', op_1_lvl: 0 }],
      },
    });

    expect(loaded.attackMode).toBe('weapon');
    expect(loaded.weaponName).toBe('Weapon');
  });

  it('defaults empowered powers with no weapon to No Attack', () => {
    const loaded = apiRoundTrip('empowered-techniques', {
      name: 'Unarmed Empowered',
      empoweredTechnique: true,
      power: { range: { steps: 0 }, parts: [] },
      technique: { parts: [] },
    });

    expect(loaded.attackMode).toBe('none');
    expect(loaded.weaponName).toBe('No Attack');
  });
});

describe('library-columnar API round-trip — powers', () => {
  it('promotes nested range/area/duration and keeps parts in payload', () => {
    const body = {
      name: 'Fireball',
      actionType: 'basic',
      range: { steps: 4 },
      area: { type: 'sphere', level: 2 },
      duration: { type: 'rounds', value: 3 },
      damage: [{ amount: 3, size: 6, type: 'fire' }],
      parts: [{ id: 294, name: 'Magic Damage', op_1_lvl: 2 }],
    };

    const { scalars, payload } = bodyToColumnar('powers', body);

    expect(scalars.rangeSteps).toBe(4);
    expect(scalars.areaType).toBe('sphere');
    expect(scalars.areaLevel).toBe(2);
    expect(scalars.durationType).toBe('rounds');
    expect(scalars.durationValue).toBe(3);
    expect(payload.parts).toHaveLength(1);

    const loaded = apiRoundTrip('powers', { ...body, attackMode: 'weapon' });

    expect(loaded.attackMode).toBe('weapon');
    expect((loaded.range as { steps?: number | undefined }).steps).toBe(4);
    expect((loaded.area as { type?: string | undefined; level?: number | undefined }).type).toBe(
      'sphere',
    );
    expect(
      (loaded.duration as { type?: string | undefined; value?: number | undefined }).value,
    ).toBe(3);
    expect((loaded.parts as unknown[]).length).toBe(1);
  });

  it('persists area applyDuration and duration modifiers through columnar round-trip', () => {
    const body = {
      name: 'Lingering Sphere',
      actionType: 'basic',
      range: { steps: 2, applyDuration: true },
      area: { type: 'sphere', level: 3, applyDuration: true },
      duration: {
        type: 'minutes',
        value: 10,
        applyDuration: false,
        focus: true,
        noHarm: true,
        endsOnActivation: false,
        sustain: 2,
      },
      damage: [{ amount: 1, size: 6, type: 'fire', applyDuration: true }],
      parts: [{ id: 205, name: 'Frighten', op_1_lvl: 1, applyDuration: true }],
    };

    const { scalars, payload } = bodyToColumnar('powers', body);

    expect(scalars.areaType).toBe('sphere');
    expect(scalars.areaLevel).toBe(3);
    expect(scalars.durationType).toBe('minutes');
    expect(scalars.durationValue).toBe(10);
    expect((payload.area as { applyDuration?: boolean | undefined }).applyDuration).toBe(true);
    expect((payload.range as { applyDuration?: boolean | undefined }).applyDuration).toBe(true);
    expect(
      (payload.duration as { focus?: boolean | undefined; sustain?: number | undefined }).focus,
    ).toBe(true);
    expect(
      (payload.duration as { focus?: boolean | undefined; sustain?: number | undefined }).sustain,
    ).toBe(2);
    expect((payload.duration as { noHarm?: boolean | undefined }).noHarm).toBe(true);

    const loaded = apiRoundTrip('powers', body);

    expect(
      (
        loaded.area as {
          applyDuration?: boolean | undefined;
          type?: string | undefined;
          level?: number | undefined;
        }
      ).applyDuration,
    ).toBe(true);
    expect((loaded.area as { type?: string | undefined }).type).toBe('sphere');
    expect((loaded.area as { level?: number | undefined }).level).toBe(3);
    expect(
      (loaded.range as { applyDuration?: boolean | undefined; steps?: number | undefined })
        .applyDuration,
    ).toBe(true);
    expect((loaded.range as { steps?: number | undefined }).steps).toBe(2);
    expect((loaded.duration as { focus?: boolean | undefined }).focus).toBe(true);
    expect((loaded.duration as { noHarm?: boolean | undefined }).noHarm).toBe(true);
    expect((loaded.duration as { sustain?: number | undefined }).sustain).toBe(2);
    expect(
      (loaded.duration as { type?: string | undefined; value?: number | undefined }).type,
    ).toBe('minutes');
    expect((loaded.duration as { value?: number | undefined }).value).toBe(10);
    expect(
      (loaded.damage as Array<{ applyDuration?: boolean | undefined }>)[0]?.applyDuration,
    ).toBe(true);
    expect((loaded.parts as Array<{ applyDuration?: boolean | undefined }>)[0]?.applyDuration).toBe(
      true,
    );
  });

  it('persists targetedDefenses in payload through columnar round-trip', () => {
    const body = {
      name: 'Mind Lance',
      actionType: 'basic',
      targetedDefenses: ['Mental Fortitude', 'Resolve'],
      parts: [],
      damage: [],
    };

    const { payload } = bodyToColumnar('powers', body);
    expect(payload.targetedDefenses).toEqual(['Mental Fortitude', 'Resolve']);

    const loaded = apiRoundTrip('powers', body);
    expect(loaded.targetedDefenses).toEqual(['Mental Fortitude', 'Resolve']);
  });

  it('prefers payload damage when promoted column is an empty array', () => {
    const row = {
      id: 'power-payload-dmg',
      name: 'Arc Bolt',
      action_type: 'basic',
      damage: [],
      payload: {
        parts: [],
        damage: [{ amount: 1, size: 10, type: 'lightning' }],
      },
    };

    const loaded = rowToItem('powers', row, 'official');

    expect(loaded.damage).toEqual([{ amount: 1, size: 10, type: 'lightning' }]);
  });
});

describe('library-columnar API round-trip — items (migration hardening)', () => {
  it('prefers payload damage/properties when promoted columns are empty arrays', () => {
    const row = {
      id: 'item-1',
      name: 'Storm Axe',
      type: 'weapon',
      damage: [],
      properties: [],
      payload: {
        damage: [{ amount: 2, size: 8, type: 'slashing' }],
        properties: [{ id: 47, name: 'Quick', op_1_lvl: 0 }],
        costs: { totalTP: 2 },
      },
    };

    const loaded = rowToItem('items', row, 'user');

    expect(loaded.damage).toEqual([{ amount: 2, size: 8, type: 'slashing' }]);
    expect(loaded.properties).toHaveLength(1);
    expect((loaded.costs as { totalTP?: number | undefined }).totalTP).toBe(2);
  });

  it('uses non-empty promoted columns when present', () => {
    const row = {
      id: 'item-2',
      name: 'Plate',
      type: 'armor',
      armor_value: 3,
      properties: [{ id: 16, name: 'Armor Base', op_1_lvl: 0 }],
      payload: {
        properties: [{ id: 99, name: 'Stale Payload Prop', op_1_lvl: 0 }],
      },
    };

    const loaded = rowToItem('items', row, 'official');

    expect(loaded.armorValue).toBe(3);
    expect((loaded.properties as Array<{ name?: string | undefined }>)[0]?.name).toBe('Armor Base');
  });
});

describe('item ability requirement save and clear (86e3jpr0q)', () => {
  const requirement = { id: 6, name: 'Weapon Strength Requirement', level: 2 };

  it('saves a shield, weapon, or armor requirement', () => {
    for (const type of ['shield', 'weapon', 'armor']) {
      const { scalars } = bodyToColumnar('items', {
        name: 'Piece',
        type,
        abilityRequirement: requirement,
        properties: [],
      });
      expect(scalars.abilityRequirement).toEqual(requirement);
      expect(toDbRow(scalars).ability_requirement).toEqual(requirement);

      const loaded = apiRoundTrip('items', {
        name: 'Piece',
        type,
        abilityRequirement: requirement,
        properties: [{ id: 6, name: 'Weapon Strength Requirement', op_1_lvl: 1 }],
      });
      expect(loaded.abilityRequirement).toEqual(requirement);
    }
  });

  it('writes an explicit None so reopen does not keep the previous requirement', () => {
    for (const type of ['shield', 'weapon', 'armor']) {
      const { scalars, payload } = bodyToColumnar('items', {
        name: 'Piece',
        type,
        abilityRequirement: null,
        properties: [{ id: 15, name: 'Shield Base', op_1_lvl: 0 }],
      });
      expect(scalars.abilityRequirement).toBeNull();
      expect(payload).not.toHaveProperty('abilityRequirement');
      expect(toDbRow(scalars).ability_requirement).toBeNull();

      const loaded = apiRoundTrip('items', {
        name: 'Piece',
        type,
        abilityRequirement: null,
        properties: [{ id: 15, name: 'Shield Base', op_1_lvl: 0 }],
      });
      expect(loaded.abilityRequirement ?? null).toBeNull();
      expect(loaded.properties).toEqual([{ id: 15, name: 'Shield Base', op_1_lvl: 0 }]);
    }
  });

  it('leaves the requirement column untouched when the key is omitted', () => {
    const { scalars } = bodyToColumnar('items', { name: 'Piece', type: 'shield', properties: [] });
    expect(scalars).not.toHaveProperty('abilityRequirement');
  });
});

describe('library-columnar bodyToColumnar payload isolation', () => {
  it('does not put mechanic parts into scalar columns for techniques', () => {
    const { scalars, payload } = bodyToColumnar('techniques', {
      name: 'Test',
      attackMode: 'weapon',
      parts: [{ id: 7, name: 'Add Weapon to Technique', op_1_lvl: 0 }],
    });

    expect(scalars.parts).toBeUndefined();
    expect(payload.parts).toHaveLength(1);
    expect(scalars.weaponName).toBeUndefined();
    expect(payload.attackMode).toBe('weapon');
  });

  it('skips id/docId/_source in payload and promotes name to scalars', () => {
    const { scalars, payload } = bodyToColumnar('techniques', {
      id: 'should-not-store',
      docId: 'also-skip',
      _source: 'user',
      name: 'Clean',
      parts: [],
    });

    expect(payload.id).toBeUndefined();
    expect(payload.docId).toBeUndefined();
    expect(payload._source).toBeUndefined();
    expect(scalars.name).toBe('Clean');
    expect(payload.parts).toEqual([]);
  });
});

describe('species height/weight columnar (1dfe8wf5dbx)', () => {
  const speciesBodyBase = {
    name: 'Test Species',
    type: 'humanoid',
    sizes: ['Medium'],
  };

  it('POST body maps ave_height / ave_weight to columns and keeps them out of payload', () => {
    const { scalars, payload } = bodyToColumnarSpecies({
      ...speciesBodyBase,
      ave_height: 170,
      ave_weight: 0,
    });
    expect(scalars.ave_hgt_cm).toBe(170);
    expect(scalars.ave_wgt_kg).toBe(0);
    expect(payload).not.toHaveProperty('ave_height');
    expect(payload).not.toHaveProperty('ave_weight');
  });

  it('PATCH finite ave_height wins over merged ave_hgt_cm from existing row', () => {
    const existingRow = {
      id: 'sp-1',
      name: 'Riverfolk',
      type: 'humanoid',
      ave_hgt_cm: 170,
      payload: {},
    };
    const merged = { ...rowToItemSpecies(existingRow), ave_height: 175 };
    const { scalars, payload } = bodyToColumnarSpecies(merged);
    expect(scalars.ave_hgt_cm).toBe(175);
    expect(payload).not.toHaveProperty('ave_height');
  });

  it('rowToItemSpecies ignores payload-only ave_height / ave_weight (columns win)', () => {
    const row = {
      id: 'sp-payload',
      name: 'Payload Only',
      type: 'humanoid',
      ave_hgt_cm: null,
      ave_wgt_kg: null,
      payload: { ave_height: 170, ave_weight: 65 },
    };
    const item = rowToItemSpecies(row);
    expect(item.ave_height).toBeUndefined();
    expect(item.ave_weight).toBeUndefined();
    const mapped = mapCodexSpecies(item);
    expect(mapped.ave_height).toBeUndefined();
    expect(mapped.ave_weight).toBeUndefined();
  });

  it('rowToItemSpecies reads ave_height / ave_weight from columns only', () => {
    const row = {
      id: 'sp-col',
      name: 'Column Species',
      type: 'humanoid',
      ave_hgt_cm: 180,
      ave_wgt_kg: 72,
      payload: { ave_height: 170, ave_weight: 65 },
    };
    const item = rowToItemSpecies(row);
    expect(item.ave_height).toBe(180);
    expect(item.ave_weight).toBe(72);
  });
});

describe('library-columnar image_id parity (TASK-497)', () => {
  it('promotes camelCase image refs to scalars and keeps them out of payload', () => {
    const { scalars, payload } = bodyToColumnar('powers', {
      name: 'Firebolt',
      imageId: '11111111-1111-1111-1111-111111111111',
      imageUrl: 'https://example.com/art.jpg?v=1',
      parts: [],
    });

    expect(scalars.imageId).toBe('11111111-1111-1111-1111-111111111111');
    expect(scalars.imageUrl).toBe('https://example.com/art.jpg');
    expect(payload.imageId).toBeUndefined();
    expect(payload.imageUrl).toBeUndefined();
  });

  it('accepts snake_case image refs from official copy-on-add', () => {
    const { scalars, payload } = bodyToColumnar('creatures', {
      name: 'Wolf',
      image_id: '22222222-2222-2222-2222-222222222222',
      image_url: 'https://example.com/wolf.jpg',
    });

    expect(scalars.imageId).toBe('22222222-2222-2222-2222-222222222222');
    expect(scalars.imageUrl).toBe('https://example.com/wolf.jpg');
    expect(payload.image_id).toBeUndefined();
    expect(payload.image_url).toBeUndefined();
  });

  it('round-trips image refs for user library rows', () => {
    const loaded = apiRoundTrip(
      'powers',
      {
        name: 'Shield',
        imageId: '33333333-3333-3333-3333-333333333333',
        imageUrl: 'https://example.com/shield.jpg',
        parts: [],
      },
      'user',
    );

    expect(loaded.imageId).toBe('33333333-3333-3333-3333-333333333333');
    expect(loaded.imageUrl).toBe('https://example.com/shield.jpg');
    expect(loaded._source).toBe('user');
  });

  it('promotes species image refs to scalars and keeps them out of payload', () => {
    const { scalars, payload } = bodyToColumnarSpecies({
      name: 'Elf',
      type: 'Ancestry',
      imageId: '44444444-4444-4444-4444-444444444444',
      imageUrl: 'https://example.com/elf.jpg?cache=1',
      sizes: ['Medium'],
    });

    expect(scalars.imageId).toBe('44444444-4444-4444-4444-444444444444');
    expect(scalars.imageUrl).toBe('https://example.com/elf.jpg');
    expect(payload.imageId).toBeUndefined();
    expect(payload.imageUrl).toBeUndefined();
  });
});

describe('shield damage clear on save (86e3jwwrt)', () => {
  it('writes null when shield damage is off, and does not keep the die in payload', () => {
    const { scalars, payload } = bodyToColumnar('items', {
      name: 'Shield',
      type: 'shield',
      hasShieldDamage: false,
      shieldDamage: null,
      properties: [],
    });
    expect(scalars.shieldDamage).toBeNull();
    expect(payload).not.toHaveProperty('shieldDamage');
    expect(toDbRow(scalars).shield_damage).toBeNull();

    const loaded = apiRoundTrip('items', {
      name: 'Shield',
      type: 'shield',
      hasShieldDamage: false,
      shieldDamage: null,
      properties: [],
    });
    expect(loaded.shieldDamage ?? null).toBeNull();
  });

  it('leaves the shield damage column untouched when the key is omitted', () => {
    const { scalars } = bodyToColumnar('items', {
      name: 'Shield',
      type: 'shield',
      properties: [],
    });
    expect(scalars).not.toHaveProperty('shieldDamage');
  });
});

describe('columnarViewSelect', () => {
  it('lists identity, payload, and scalars without user_id', () => {
    const columns = columnarViewSelect('powers').split(', ');
    expect(columns).toContain('id');
    expect(columns).toContain('payload');
    expect(columns).toContain('name');
    expect(columns).toContain('rules_version');
    expect(columns).not.toContain('user_id');
  });
});

describe('rules_version stamp mapping', () => {
  it('lets the DB column win over a stale payload stamp on rowToItem', () => {
    const loaded = rowToItem(
      'powers',
      {
        id: 'p-stamp',
        name: 'Bolt',
        rules_version: 'soc-v1',
        payload: { rulesVersion: 'stale-payload', parts: [], damage: [] },
      },
      'user',
    );
    expect(loaded.rulesVersion).toBe('soc-v1');
  });

  it('lets the DB column win over a stale payload stamp on rowToItemSpecies', () => {
    const loaded = rowToItemSpecies({
      id: 'sp-stamp',
      name: 'Human',
      rules_version: 'soc-v1',
      payload: { rulesVersion: 'stale-payload', customNote: 'kept' },
    });
    expect(loaded.rulesVersion).toBe('soc-v1');
    expect(loaded.customNote).toBe('kept');
  });

  it('falls back to soc-v1 when a legacy row has no rules_version', () => {
    const loaded = rowToItem('powers', { id: 'p-legacy', name: 'Bolt', payload: {} }, 'user');
    expect(loaded.rulesVersion).toBe('soc-v1');
  });

  it('keeps client stamp keys out of columnar payload', () => {
    const { scalars, payload } = bodyToColumnar('powers', {
      name: 'Bolt',
      rulesVersion: 'bogus-v99',
      rules_version: 'bogus-v99',
      parts: [],
    });
    expect(scalars.rulesVersion).toBeUndefined();
    expect(scalars.rules_version).toBeUndefined();
    expect(payload.rulesVersion).toBeUndefined();
    expect(payload.rules_version).toBeUndefined();
  });
});

describe('catalog listing (ADR-0027)', () => {
  it('keeps catalogListing off user payloads', () => {
    const { scalars, payload } = bodyToColumnar('powers', {
      name: 'Acid Spit',
      catalogListing: 'unlisted',
    });
    expect(payload.catalogListing).toBeUndefined();
    expect(payload.catalog_listing).toBeUndefined();
    expect(scalars.catalogListing).toBeUndefined();
    expect(scalars.catalog_listing).toBeUndefined();
  });

  it('stamps catalogListing on official reads only', () => {
    const official = rowToItem(
      'powers',
      { id: 'p1', name: 'Acid Spit', catalog_listing: 'unlisted', payload: {} },
      'official',
    );
    const user = rowToItem(
      'powers',
      { id: 'p1', name: 'Acid Spit', catalog_listing: 'unlisted', payload: {} },
      'user',
    );
    expect(official.catalogListing).toBe('unlisted');
    expect(official._source).toBe('official');
    expect(user.catalogListing).toBeUndefined();
  });
});
