import { describe, expect, it } from 'vitest';
import {
  buildCodexEquipmentColumns,
  buildCodexEquipmentDetailSections,
  CODEX_EQUIPMENT_HEADER_COLUMNS,
  equipmentCurrency,
  persistEquipmentCost,
  filterCodexEquipment,
} from './equipment-list';
import { EMPTY_ARMAMENT_FILTERS } from '@/lib/library/armament-filters';
import { parseArchetypePathData } from '@/lib/game/archetype-path';
import {
  buildPathRecommendationIndex,
  pathRecommendedEntityIds,
} from '@/lib/game/path-recommendation-index';
import type { ArmamentCharacterContext } from '@/lib/library/armament-character-context';
import type { CodexEquipmentItem } from '@/types/codex';
import type { ItemPropertyTpRow } from '@/lib/calculators/item-calc';

const SHARP: ItemPropertyTpRow = {
  id: 1,
  name: 'Sharp',
  description: '',
  base_c: 2,
  op_1_c: 0,
  base_ip: 2,
  op_1_ip: 0,
  base_tp: 4,
};

const ctx: ArmamentCharacterContext = {
  abilities: {
    strength: 0,
    agility: 0,
    vitality: 0,
    acuity: 0,
    intelligence: 0,
    charisma: 0,
  },
  armamentMax: 2,
  currency: 40,
  level: 6,
};

function item(
  partial: Partial<CodexEquipmentItem> & Pick<CodexEquipmentItem, 'id' | 'name'>,
): CodexEquipmentItem {
  return {
    type: 'equipment',
    description: '',
    gold_cost: 0,
    currency: 0,
    properties: [],
    ...partial,
  };
}

describe('codex equipment-list', () => {
  it('headers are Category / Currency / Rarity (no Cost, Damage, or DR)', () => {
    const keys = CODEX_EQUIPMENT_HEADER_COLUMNS.map((h) => h.key);
    expect(keys).toEqual(['name', 'category', 'currency', 'rarity']);
    expect(keys).not.toContain('cost');
    expect(keys).not.toContain('damage');
    expect(keys).not.toContain('dr');
  });

  it('currency cells are plain numbers without a c suffix or highlight', () => {
    const cols = buildCodexEquipmentColumns(
      item({ id: '1', name: 'Rope', currency: 12, category: 'Adventuring', rarity: 'Common' }),
    );
    const currencyCol = cols.find((c) => c.key === 'currency');
    expect(currencyCol?.value).toBe(12);
    expect(currencyCol?.highlight).toBeUndefined();
    expect(String(currencyCol?.value)).not.toMatch(/c/i);
  });

  it('prefers currency over gold_cost', () => {
    expect(equipmentCurrency({ currency: 5, gold_cost: 99 })).toBe(5);
    expect(equipmentCurrency({ gold_cost: 7 })).toBe(7);
  });

  it('codex armament columns use calculated market currency, not stored catalog (1dfe8wf3xew)', () => {
    const cols = buildCodexEquipmentColumns(
      item({
        id: 'blade',
        name: 'Blade',
        type: 'weapon',
        currency: 5,
        gold_cost: 5,
        category: 'Weapon',
        rarity: 'Common',
        properties: ['Sharp'],
      }),
      [SHARP],
    );
    const currencyCol = cols.find((c) => c.key === 'currency');
    expect(currencyCol?.value).toBe(31);
    expect(currencyCol?.value).not.toBe(5);
  });

  it('armament with unmatched property keeps stored catalog currency (1dfe8wf3xew)', () => {
    const cols = buildCodexEquipmentColumns(
      item({
        id: 'blade',
        name: 'Blade',
        type: 'weapon',
        currency: 5,
        gold_cost: 5,
        category: 'Weapon',
        rarity: 'Common',
        properties: [{ name: 'Nope' }],
      }),
      [SHARP],
    );
    expect(cols.find((c) => c.key === 'currency')?.value).toBe(5);
  });

  it('armament with unmatched property keeps stored rarity (1dfe8wf3xew)', () => {
    const cols = buildCodexEquipmentColumns(
      item({
        id: 'blade',
        name: 'Blade',
        type: 'weapon',
        currency: 5,
        gold_cost: 5,
        category: 'Weapon',
        rarity: 'Rare',
        properties: [{ name: 'Nope' }],
      }),
      [SHARP],
    );
    expect(cols.find((c) => c.key === 'rarity')?.value).toBe('Rare');
  });

  it('codex gear columns keep stored catalog currency', () => {
    const cols = buildCodexEquipmentColumns(
      item({ id: 'rope', name: 'Rope', currency: 12, category: 'Adventuring', rarity: 'Common' }),
    );
    expect(cols.find((c) => c.key === 'currency')?.value).toBe(12);
  });

  it('persistEquipmentCost prefers catalog currency over stored cost (TASK-873)', () => {
    expect(persistEquipmentCost({ currency: 20, cost: 5 })).toBe(20);
    expect(persistEquipmentCost({ cost: 12 })).toBe(12);
    expect(persistEquipmentCost({})).toBe(0);
  });

  it('does not chip Damage, DR, or Weight on mixed gear browse', () => {
    const sections = buildCodexEquipmentDetailSections(
      item({ id: 'w', name: 'Sword', damage: '1d8 Slashing', armor_value: 2, weight: 3 }),
    );
    const labels = sections.flatMap((s) => s.chips.map((c) => c.name));
    expect(labels.some((n) => /damage/i.test(n))).toBe(false);
    expect(labels.some((n) => /damage reduction/i.test(n))).toBe(false);
    expect(labels.some((n) => /weight/i.test(n))).toBe(false);
  });

  it('chips Training Points when properties have valued TP (TASK-825)', () => {
    const sections = buildCodexEquipmentDetailSections(
      item({
        id: 't',
        name: 'Kit',
        category: 'Tools',
        currency: 10,
        rarity: 'Common',
        properties: ['Grapple'],
      }),
      [{ id: 1, name: 'Grapple', description: '', base_tp: 2 }],
    );
    const labels = sections.flatMap((s) => s.chips.map((c) => c.name));
    expect(labels.some((n) => /training points\s+2/i.test(n))).toBe(true);
    expect(CODEX_EQUIPMENT_HEADER_COLUMNS.map((h) => h.key)).not.toContain('tp');
  });

  it('applies search, category, min currency, and optional affordability without TP gates', () => {
    const items = [
      item({ id: 'a', name: 'Cheap kit', category: 'Tools', currency: 10, rarity: 'Common' }),
      item({ id: 'b', name: 'Fancy kit', category: 'Tools', currency: 80, rarity: 'Rare' }),
      item({ id: 'c', name: 'Rope', category: 'Adventuring', currency: 15, rarity: 'Common' }),
    ];
    const filtered = filterCodexEquipment(
      items,
      { search: 'kit', categoryFilter: 'Tools', rarityFilter: '', rulesSources: [] },
      { ...EMPTY_ARMAMENT_FILTERS, affordableCurrencyOnly: true },
      ctx,
    );
    expect(filtered.map((r) => r.id)).toEqual(['a']);
  });

  it('keeps only equipment the selected paths recommend (armaments + gear bags)', () => {
    const items = [
      item({ id: 'sword', name: 'Sword', category: 'Weapon', currency: 10, rarity: 'Common' }),
      item({ id: 'torch', name: 'Torch', category: 'Adventuring', currency: 2, rarity: 'Common' }),
      item({ id: 'hat', name: 'Hat', category: 'Adventuring', currency: 4, rarity: 'Common' }),
    ];
    const index = buildPathRecommendationIndex({
      paths: [
        {
          id: 'p-gear',
          name: 'Equipment Path',
          type: 'martial',
          path_data: parseArchetypePathData({
            level1: { armaments: ['sword:1'], equipment: ['torch'] },
          }),
        },
      ],
      entities: items,
      kind: ['armaments', 'equipment'],
    });
    const filtered = filterCodexEquipment(
      items,
      { search: '', categoryFilter: '', rarityFilter: '', rulesSources: [] },
      EMPTY_ARMAMENT_FILTERS,
      null,
      pathRecommendedEntityIds(index, ['p-gear']),
    );
    expect(filtered.map((r) => r.id).sort()).toEqual(['sword', 'torch']);
  });
});
