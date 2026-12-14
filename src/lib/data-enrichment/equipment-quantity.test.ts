import { describe, expect, it } from 'vitest';
import type { UserItem } from '@/hooks/use-user-library';
import type { Character } from '@/types';
import type { Item } from '@/types/equipment';
import { cleanForSave, enrichCharacterData } from '@/lib/data-enrichment';
import { mapEquipmentRows } from '@/components/character-sheet/library-entity-rows';
import type { LibraryEntityRowContext } from '@/components/character-sheet/library-entity-rows';

const bedRoll: UserItem = {
  id: 'bed-roll',
  docId: 'bed-roll',
  name: 'Bed Roll',
  type: 'equipment',
  properties: [],
};

function gearSheet(): Character {
  return {
    equipment: {
      items: [
        { id: 'bed-roll', name: 'Bed Roll', quantity: 0 },
        { id: 'spare-rope', name: 'Spare Rope', quantity: 0 },
        { id: 'rations', name: 'Rations', quantity: 2 },
        { id: 'torch', name: 'Torch' },
      ],
    },
  } as unknown as Character;
}

function enrichGear(character: Character) {
  return enrichCharacterData(character, [], [], [bedRoll]);
}

const sheetRowCtx: LibraryEntityRowContext = {
  powerPartsDb: [],
  techniquePartsDb: [],
  itemPropertiesDb: [],
  abilities: {
    strength: 0,
    vitality: 0,
    agility: 0,
    acuity: 0,
    intelligence: 0,
    charisma: 0,
  },
  currentEnergy: 0,
  showLibraryEditControls: false,
  rollContext: null,
  hasMissingForEntry: () => false,
};

function currencyColumnValue(row: ReturnType<typeof mapEquipmentRows>[0]) {
  return row?.columns?.find((column) => column.key === 'currency')?.value;
}

describe('inventory unit cost enrich + sheet currency', () => {
  const axeLibrary: UserItem = {
    id: 'axe',
    docId: 'axe',
    name: 'Battleaxe',
    type: 'weapon',
    properties: [{ id: 1, name: 'Sharp', op_1_lvl: 0 }],
  };

  const bagCodex = {
    id: '2',
    name: 'Bag',
    type: 'equipment' as const,
    description: '',
    currency: 6,
    gold_cost: 6,
    properties: [] as string[],
  };

  it('passes saved cost through enrich; fills catalog cost only when cost is missing', () => {
    const withSaved = enrichCharacterData(
      {
        equipment: {
          items: [{ id: '2', name: 'Bag', cost: 20 }],
          weapons: [{ id: 'axe', name: 'Battleaxe', cost: 51 }],
        },
      } as Character,
      [],
      [],
      [axeLibrary],
      [bagCodex],
    );
    expect(withSaved.equipment[0]?.cost).toBe(20);
    expect(withSaved.weapons[0]?.cost).toBe(51);

    const nullSnapshot = enrichCharacterData(
      {
        equipment: {
          items: [{ id: '2', name: 'Bag' }],
        },
      } as Character,
      [],
      [],
      [],
      [bagCodex],
    );
    expect(nullSnapshot.equipment[0]?.cost).toBe(6);

    const savedRow = mapEquipmentRows(
      [{ id: '2', name: 'Bag', type: 'equipment', cost: 20 } as Item],
      sheetRowCtx,
    )[0]!;
    expect(currencyColumnValue(savedRow)).toBe(20);

    const filledRow = mapEquipmentRows([nullSnapshot.equipment[0] as Item], sheetRowCtx)[0]!;
    expect(currencyColumnValue(filledRow)).toBe(6);
  });

  it('keeps saved and enriched costs through cleanForSave reload', () => {
    const character = {
      equipment: {
        items: [{ id: '2', name: 'Bag', cost: 6 }],
        weapons: [{ id: 'axe', name: 'Battleaxe', cost: 51 }],
      },
    } as Character;

    const enriched = enrichCharacterData(character, [], [], [axeLibrary], [bagCodex]);
    expect(enriched.equipment[0]?.cost).toBe(6);
    expect(enriched.weapons[0]?.cost).toBe(51);

    const saved = cleanForSave(character);
    const reloaded = enrichCharacterData(saved as Character, [], [], [axeLibrary], [bagCodex]);
    expect(reloaded.equipment[0]?.cost).toBe(6);
    expect(reloaded.weapons[0]?.cost).toBe(51);
  });
});

describe('gear quantity 0', () => {
  it('stays 0 through enrich and save, and a missing quantity still defaults to 1', () => {
    const shown = enrichGear(gearSheet());
    const byId = Object.fromEntries(shown.equipment.map((item) => [item.id, item.quantity]));

    expect(shown.equipment).toHaveLength(4);
    expect(byId['bed-roll']).toBe(0);
    expect(byId['spare-rope']).toBe(0);
    expect(byId.rations).toBe(2);
    expect(byId.torch).toBe(1);

    const saved = cleanForSave(gearSheet());
    const savedItems = (saved.equipment?.items ?? []) as Array<{
      id?: string;
      quantity?: number;
    }>;
    const savedById = Object.fromEntries(savedItems.map((item) => [item.id, item.quantity]));

    expect(savedItems).toHaveLength(4);
    expect(savedById['bed-roll']).toBe(0);
    expect(savedById['spare-rope']).toBe(0);
    expect(savedById.rations).toBe(2);
    expect(savedById.torch).toBeUndefined();

    const reloaded = enrichGear(saved as Character);
    const reloadedById = Object.fromEntries(
      reloaded.equipment.map((item) => [item.id, item.quantity]),
    );
    expect(reloaded.equipment).toHaveLength(4);
    expect(reloadedById['bed-roll']).toBe(0);
    expect(reloadedById['spare-rope']).toBe(0);
    expect(reloadedById.rations).toBe(2);
    expect(reloadedById.torch).toBe(1);
  });
});
