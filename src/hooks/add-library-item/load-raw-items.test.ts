import { describe, expect, it } from 'vitest';
import { loadEmpoweredRawItems, loadRawItemsForType } from './load-raw-items';
import type { LibraryItem, LibraryTechnique, UserItem, UserTechnique } from '@/types/library';

const idleLoading = {
  powersLoading: false,
  techniquesLoading: false,
  itemsLoading: false,
  equipmentLoading: false,
  publicPowersLoading: false,
  publicTechniquesLoading: false,
  publicItemsLoading: false,
};

const weaponArmorShieldFixtures = {
  userPowers: [],
  userTechniques: [],
  codexEquipment: [],
  publicPowers: [],
  publicTechniques: [],
  loading: idleLoading,
  userItems: [
    { id: 'u-weapon', docId: 'u-weapon', name: 'User Sword', type: 'weapon', properties: [] },
    { id: 'u-armor', docId: 'u-armor', name: 'User Mail', type: 'armor', properties: [] },
    { id: 'u-shield', docId: 'u-shield', name: 'User Shield', type: 'shield', properties: [] },
    { id: 'u-equip', docId: 'u-equip', name: 'User Rope', type: 'equipment', properties: [] },
  ] satisfies UserItem[],
  publicItems: [
    { id: 'p-weapon', docId: 'p-weapon', name: 'Public Sword', type: 'weapon', properties: [] },
    { id: 'p-armor', docId: 'p-armor', name: 'Public Mail', type: 'armor', properties: [] },
    { id: 'p-shield', docId: 'p-shield', name: 'Public Shield', type: 'shield', properties: [] },
    { id: 'p-equip', docId: 'p-equip', name: 'Public Rope', type: 'equipment', properties: [] },
  ] satisfies LibraryItem[],
};

describe('loadRawItemsForType weapon, armor, shield', () => {
  it('returns my and public rows per kind and excludes equipment', () => {
    const weapon = loadRawItemsForType({ ...weaponArmorShieldFixtures, itemType: 'weapon' });
    expect(weapon.rawItems).toEqual([
      {
        id: 'u-weapon',
        docId: 'u-weapon',
        name: 'User Sword',
        type: 'weapon',
        properties: [],
        _source: 'my',
      },
      {
        id: 'p-weapon',
        docId: 'p-weapon',
        name: 'Public Sword',
        type: 'weapon',
        properties: [],
        _source: 'public',
      },
    ]);
    expect(weapon.isLoading).toBe(false);

    const armor = loadRawItemsForType({ ...weaponArmorShieldFixtures, itemType: 'armor' });
    expect(armor.rawItems).toEqual([
      {
        id: 'u-armor',
        docId: 'u-armor',
        name: 'User Mail',
        type: 'armor',
        properties: [],
        _source: 'my',
      },
      {
        id: 'p-armor',
        docId: 'p-armor',
        name: 'Public Mail',
        type: 'armor',
        properties: [],
        _source: 'public',
      },
    ]);
    expect(armor.isLoading).toBe(false);

    const shield = loadRawItemsForType({ ...weaponArmorShieldFixtures, itemType: 'shield' });
    expect(shield.rawItems).toEqual([
      {
        id: 'u-shield',
        docId: 'u-shield',
        name: 'User Shield',
        type: 'shield',
        properties: [],
        _source: 'my',
      },
      {
        id: 'p-shield',
        docId: 'p-shield',
        name: 'Public Shield',
        type: 'shield',
        properties: [],
        _source: 'public',
      },
    ]);
    expect(shield.isLoading).toBe(false);
  });
});

describe('loadRawItemsForType equipment', () => {
  it('does not copy properties from official codex equipment rows', () => {
    const { rawItems } = loadRawItemsForType({
      itemType: 'equipment',
      userPowers: [],
      userTechniques: [],
      userItems: [],
      codexEquipment: [
        {
          id: 'eq-rope',
          name: 'Rope',
          description: 'Hemp rope.',
          type: 'equipment',
        },
      ],
      publicPowers: [],
      publicTechniques: [],
      publicItems: [],
      loading: idleLoading,
    });

    expect(rawItems).toHaveLength(1);
    expect(rawItems[0]).not.toHaveProperty('properties');
    expect((rawItems[0] as { _source?: string })._source).toBe('public');
  });
});

describe('loadEmpoweredRawItems', () => {
  it('lists user rows first as my, then normalized public rows as public', () => {
    const user: UserTechnique[] = [
      { id: 'u-et-1', name: 'My Empowered', docId: 'u-et-1' } as UserTechnique,
    ];
    const pub: LibraryTechnique[] = [
      {
        id: 'p-et-1',
        name: 'Official Empowered',
        docId: 'p-et-1',
        parts: [],
        isReaction: undefined,
      },
    ];

    const raw = loadEmpoweredRawItems({
      userEmpoweredTechniques: user,
      publicEmpoweredTechniques: pub,
    });

    expect(raw).toHaveLength(2);
    expect((raw[0] as { _source: string; id: string })._source).toBe('my');
    expect((raw[0] as { id: string }).id).toBe('u-et-1');
    expect((raw[1] as { _source: string })._source).toBe('public');
    expect((raw[1] as { docId: string }).docId).toBe('p-et-1');
    expect((raw[1] as { isReaction: boolean }).isReaction).toBe(false);
  });

  it('does not dedupe rows that share the same docId or id', () => {
    const user: UserTechnique[] = [
      { id: 'shared-id', name: 'User copy', docId: 'shared-id' } as UserTechnique,
    ];
    const pub: LibraryTechnique[] = [
      { id: 'shared-id', name: 'Public copy', docId: 'shared-id', parts: [] },
    ];

    const raw = loadEmpoweredRawItems({
      userEmpoweredTechniques: user,
      publicEmpoweredTechniques: pub,
    });

    expect(raw).toHaveLength(2);
  });

  it('does not drop rows with empty docId and id', () => {
    const user: UserTechnique[] = [{ id: '', name: 'No id row', docId: '' } as UserTechnique];

    const raw = loadEmpoweredRawItems({
      userEmpoweredTechniques: user,
      publicEmpoweredTechniques: [],
    });

    expect(raw).toHaveLength(1);
    expect((raw[0] as { name: string }).name).toBe('No id row');
  });
});
