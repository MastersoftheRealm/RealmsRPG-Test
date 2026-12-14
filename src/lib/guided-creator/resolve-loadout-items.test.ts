import { describe, expect, it } from 'vitest';
import {
  buildEquipmentLookup,
  draftArmamentRefs,
  pruneUnresolvedLoadoutRefs,
  rebucketLoadoutByLookup,
  resolveRevealLoadoutItems,
} from '@/lib/guided-creator/resolve-loadout-items';

const GREATSword = '486b9ac9-16e3-49f8-80de-6d4c9ebbf3bc';
const SCALEMAIL = '8ca40c97-851c-4381-a6dd-e0724a6927cf';

describe('resolve-loadout-items', () => {
  const lookup = buildEquipmentLookup(
    [
      {
        id: GREATSword,
        docId: GREATSword,
        name: 'Greatsword',
        type: 'weapon',
        properties: [],
        damage: [{ amount: 1, size: 8, type: 'slashing' }],
      },
    ],
    [
      {
        id: '3',
        name: 'Bandage',
        type: 'equipment',
        description: 'Stabilizes wounds.',
        gold_cost: 0,
        currency: 0,
        properties: [],
      },
    ],
  );

  it('rebuckets misclassified armor out of weapons for custom drafts', () => {
    const lookupWithArmor = buildEquipmentLookup(
      [
        {
          id: GREATSword,
          docId: GREATSword,
          name: 'Greatsword',
          type: 'weapon',
          properties: [],
          damage: [{ amount: 1, size: 8, type: 'slashing' }],
        },
        {
          id: SCALEMAIL,
          docId: SCALEMAIL,
          name: 'Scalemail',
          type: 'armor',
          properties: [],
          damageReduction: 14,
        },
      ],
      [],
    );
    expect(
      rebucketLoadoutByLookup(
        [
          { id: GREATSword, quantity: 1 },
          { id: SCALEMAIL, quantity: 1 },
        ],
        [],
        lookupWithArmor,
      ),
    ).toEqual({
      loadoutWeapons: [{ id: GREATSword, quantity: 1 }],
      loadoutArmor: [{ id: SCALEMAIL, quantity: 1 }],
      armaments: [
        { id: GREATSword, quantity: 1 },
        { id: SCALEMAIL, quantity: 1 },
      ],
    });
  });

  it('prunes unresolved loadout refs when lookup is ready', () => {
    const lookup = buildEquipmentLookup(
      [
        {
          id: GREATSword,
          docId: GREATSword,
          name: 'Greatsword',
          type: 'weapon',
          properties: [],
          damage: [{ amount: 1, size: 8, type: 'slashing' }],
        },
      ],
      [],
    );
    expect(
      pruneUnresolvedLoadoutRefs(
        [
          { id: GREATSword, quantity: 1 },
          { id: 'stale-kit-id', quantity: 1 },
        ],
        lookup,
      ),
    ).toEqual([{ id: GREATSword, quantity: 1 }]);
  });

  it('indexes official items by docId and matches draft ids case-insensitively', () => {
    const lookup = buildEquipmentLookup(
      [
        {
          id: 'lib-row',
          docId: GREATSword,
          name: 'Custom Greatsword',
          type: 'weapon',
          properties: [],
        },
      ],
      [],
    );
    const items = resolveRevealLoadoutItems(
      {
        loadoutWeapons: [{ id: GREATSword.toUpperCase(), quantity: 1 }],
        loadoutArmor: [],
        armaments: [{ id: 'stale-uuid', quantity: 1 }],
        equipment: [],
      },
      lookup,
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.name).toBe('Custom Greatsword');
    expect(items[0]?.resolved).toBe(true);
  });

  it('resolves official and codex refs on draft armaments', () => {
    const items = resolveRevealLoadoutItems(
      {
        loadoutWeapons: [{ id: GREATSword, quantity: 1 }],
        loadoutArmor: [],
        armaments: [{ id: GREATSword, quantity: 1 }],
        equipment: [],
      },
      lookup,
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.name).toBe('Greatsword');
    expect(items[0]?.categoryLabel).toBe('Weapon');
  });

  it('marks missing draft refs as unresolved', () => {
    const items = resolveRevealLoadoutItems(
      {
        loadoutWeapons: [],
        loadoutArmor: [{ id: SCALEMAIL, quantity: 1 }],
        armaments: [{ id: SCALEMAIL, quantity: 1 }],
        equipment: [],
      },
      lookup,
      'Missing',
    );
    expect(items[0]?.name).toBe('Missing');
    expect(items[0]?.resolved).toBe(false);
  });

  it('prefers phased weapon/armor buckets over stale armaments', () => {
    expect(
      draftArmamentRefs({
        loadoutWeapons: [{ id: GREATSword, quantity: 1 }],
        loadoutArmor: [{ id: SCALEMAIL, quantity: 1 }],
        armaments: [{ id: 'stale-uuid', quantity: 1 }],
      }).map((r) => r.id),
    ).toEqual([GREATSword, SCALEMAIL]);
  });

  it('falls back to legacy armaments when phased buckets are empty', () => {
    expect(
      draftArmamentRefs({
        loadoutWeapons: [],
        loadoutArmor: [],
        armaments: [{ id: GREATSword, quantity: 1 }],
      }),
    ).toEqual([{ id: GREATSword, quantity: 1 }]);
  });

  it('resolveRevealLoadoutItems appends general equipment after armaments', () => {
    const lookup = buildEquipmentLookup(
      [
        {
          id: 'gs',
          docId: 'gs',
          name: 'Greatsword',
          type: 'weapon',
          properties: [],
        },
      ],
      [
        {
          id: 'bag',
          name: 'Bag',
          type: 'equipment',
          description: '',
          currency: 0,
          gold_cost: 0,
          properties: [],
        },
      ],
    );
    const names = resolveRevealLoadoutItems(
      {
        loadoutWeapons: [{ id: 'gs', quantity: 1 }],
        loadoutArmor: [],
        armaments: [{ id: 'gs', quantity: 1 }],
        equipment: [{ id: 'bag', quantity: 1 }],
      },
      lookup,
    ).map((item) => item.name);
    expect(names).toEqual(['Greatsword', 'Bag']);
  });
});
