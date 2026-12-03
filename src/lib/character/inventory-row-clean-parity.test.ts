import { describe, expect, it } from 'vitest';
import type { Character } from '@/types';
import { cleanForSave } from '@/lib/data-enrichment/clean-for-save';
import { leanEquipmentForRelationalSave } from '@/lib/character/relational-lean-save';

const ROW_ID = '10000000-0000-4000-8000-000000000001';

function characterWithItem(item: Record<string, unknown>): Character {
  return {
    id: 'c1',
    name: 'Hero',
    level: 1,
    abilities: {
      strength: 0,
      vitality: 0,
      agility: 0,
      acuity: 0,
      intelligence: 0,
      charisma: 0,
    },
    equipment: { items: [item], weapons: [], armor: [], shields: [] },
  } as unknown as Character;
}

describe('inventory row cleaner parity (cleanForSave vs leanEquipmentForRelationalSave)', () => {
  it('stored cost: both paths deep-equal the same lean row (B)', () => {
    const row = {
      inventoryRowId: ROW_ID,
      id: 'health-potion',
      name: 'Health Potion',
      quantity: 3,
      cost: 25,
    };
    const character = characterWithItem(row);
    const viaSave = (cleanForSave(character) as { equipment?: { items: unknown[] } }).equipment
      ?.items[0];
    const viaLean = (leanEquipmentForRelationalSave(character.equipment) as { items: unknown[] })
      .items[0];
    expect(viaSave).toEqual(viaLean);
    expect(viaSave).toMatchObject({ cost: 25, inventoryRowId: ROW_ID });
  });

  it('missing cost: neither path injects cost', () => {
    const row = {
      inventoryRowId: ROW_ID,
      id: 'health-potion',
      name: 'Health Potion',
      quantity: 1,
    };
    const character = characterWithItem(row);
    const viaSave = (cleanForSave(character) as { equipment?: { items: unknown[] } }).equipment
      ?.items[0] as Record<string, unknown>;
    const viaLean = (leanEquipmentForRelationalSave(character.equipment) as { items: unknown[] })
      .items[0] as Record<string, unknown>;
    expect(viaSave).toEqual(viaLean);
    expect(viaSave).not.toHaveProperty('cost');
    expect(viaLean).not.toHaveProperty('cost');
  });
});
