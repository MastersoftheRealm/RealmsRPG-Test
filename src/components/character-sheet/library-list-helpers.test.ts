import { describe, expect, it } from 'vitest';
import { deriveDamageReductionFromProperties } from '@/lib/calculators/item-calc';
import { defined } from '@/lib/utils';
import {
  buildPlayArmorRowColumns,
  deriveArmorItemCombatStats,
  getEquippedArmorQuickRef,
  partDataToChips,
} from './library-list-helpers';
import type { PartData } from '@/components/patterns';
import type { Item } from '@/types';

describe('partDataToChips (character sheet)', () => {
  it('uses expandable chips with TP cost label even when there are no options', () => {
    const parts: PartData[] = [
      {
        name: 'Strike',
        description: 'Deal damage.',
        tpCost: 3,
        category: 'cost',
      },
    ];

    const chips = partDataToChips(parts);
    const chip = defined(chips[0]);
    expect(chips).toHaveLength(1);
    expect(chip.kind).toBe('expandable');
    expect(chip.costLabel).toBe('TP');
    expect(chip.cost).toBe(3);
    expect(chip.description).toContain('Deal damage.');
  });

  it('keeps expandable kind when option levels are present', () => {
    const parts: PartData[] = [
      {
        name: 'Focus',
        description: 'Concentrate.',
        tpCost: 1,
        options: [{ label: 'Option 1', level: 2, description: 'Better focus' }],
        optionLevels: { opt1: 2, opt2: 0, opt3: 0 },
      },
    ];

    const chips = partDataToChips(parts);
    const chip = defined(chips[0]);
    expect(chip.kind).toBe('expandable');
    expect(chip.costLabel).toBe('TP');
    expect(chip.level).toBe(2);
  });
});

describe('deriveArmorItemCombatStats / getEquippedArmorQuickRef', () => {
  it('reads armorValue from enriched-style items (matches library DR column)', () => {
    const item = {
      id: 'a1',
      name: 'Mail',
      equipped: true,
      armorValue: 3,
      critRange: 1,
    } as Item;

    expect(deriveArmorItemCombatStats(item)).toEqual({
      damageReduction: 3,
      criticalRangeIncrease: 1,
    });
  });

  it('falls back to libraryItem scalars when top-level DR is missing', () => {
    const item = {
      id: 'a2',
      name: 'Hide',
      equipped: true,
      libraryItem: { armorValue: 2, criticalRangeIncrease: 0 },
    } as Item;

    expect(deriveArmorItemCombatStats(item).damageReduction).toBe(2);
  });

  it('aggregates equipped armor only and computes Critical Range from evasion', () => {
    const armor = [
      { id: 'eq', name: 'Plate', equipped: true, armorValue: 4 } as Item,
      { id: 'bag', name: 'Leather', equipped: false, armorValue: 1 } as Item,
    ];
    expect(getEquippedArmorQuickRef(armor, 12)).toEqual({
      damageReduction: 4,
      criticalRangeIncrease: 0,
      criticalRange: 22, // 12 + 10 + 0
    });
  });

  it('adds Critical Range +1 as 1 + op_1_lvl onto Evasion + 10', () => {
    const armor = [
      {
        id: 'eq',
        name: 'Mail',
        equipped: true,
        armorValue: 3,
        properties: [{ id: 22, name: 'Critical Range +1', op_1_lvl: 1 }],
      } as unknown as Item,
    ];
    expect(getEquippedArmorQuickRef(armor, 14)).toEqual({
      damageReduction: 3,
      criticalRangeIncrease: 2,
      criticalRange: 26, // 14 + 10 + (1 + 1)
    });
  });

  it('buildPlayArmorRowColumns shows Damage Reduction from the property when no number is stored', () => {
    const props = [{ id: 1, name: 'Damage Reduction', op_1_lvl: 3 }];
    expect(deriveDamageReductionFromProperties(props)).toBe(4);
    const cols = buildPlayArmorRowColumns({ properties: props });
    expect(cols.find((c) => c.key === 'dr')?.value).toBe('4');
  });

  it('buildPlayArmorRowColumns shows Crit + from armor properties (creature stat block)', () => {
    const cols = buildPlayArmorRowColumns({
      armorValue: 4,
      properties: [{ id: 22, name: 'Critical Range +1', op_1_lvl: 0 }],
    });
    expect(cols.find((c) => c.key === 'crit')?.value).toBe('+1');
    expect(cols.find((c) => c.key === 'dr')?.value).toBe('4');
  });

  it('treats Critical Range Increase as the same property as Critical Range +1', () => {
    const item = {
      id: 'a3',
      name: 'Scale',
      equipped: true,
      properties: [{ name: 'Critical Range Increase', op_1_lvl: 0 }],
    } as unknown as Item;
    expect(deriveArmorItemCombatStats(item).criticalRangeIncrease).toBe(1);
  });

  it('sums every equipped character armor', () => {
    const armor = [
      { id: 'a', name: 'Hide', equipped: true, armorValue: 2 } as Item,
      { id: 'b', name: 'Plate', equipped: true, armorValue: 4 } as Item,
    ];
    expect(getEquippedArmorQuickRef(armor, 10)?.damageReduction).toBe(6);
  });

  it('returns null when no armor is equipped', () => {
    expect(
      getEquippedArmorQuickRef([{ id: 'x', name: 'Mail', equipped: false } as Item], 10),
    ).toBeNull();
  });

  it('(iii) keeps stored armorValue 0 instead of falling back to the DR property', () => {
    const item = {
      id: 'zero-dr',
      name: 'Padded',
      armorValue: 0,
      properties: [{ name: 'Damage Reduction', op_1_lvl: 2 }],
    } as unknown as Item;
    expect(deriveArmorItemCombatStats(item).damageReduction).toBe(0);
  });

  it('(iv) prefers item armorValue over libraryItem damageReduction', () => {
    const item = {
      id: 'prec',
      name: 'Layered',
      armorValue: 5,
      libraryItem: { damageReduction: 3 },
    } as Item;
    expect(deriveArmorItemCombatStats(item).damageReduction).toBe(5);
  });

  it('reads armor_value when other scalars are missing', () => {
    const item = {
      id: 'av',
      name: 'Scalar',
      armor_value: 2,
    } as unknown as Item;
    expect(deriveArmorItemCombatStats(item).damageReduction).toBe(2);
  });

  it('reads Damage Reduction from string property names on item.properties', () => {
    const stats = deriveArmorItemCombatStats({
      properties: ['Damage Reduction'],
    });
    expect(stats.damageReduction).toBe(1);
    expect(stats.criticalRangeIncrease).toBe(0);
  });

  it('reads Critical Range +1 from string property names on item.properties', () => {
    const stats = deriveArmorItemCombatStats({
      properties: ['Critical Range +1'],
    });
    expect(stats.damageReduction).toBe(0);
    expect(stats.criticalRangeIncrease).toBe(1);
  });

  it('reads Damage Reduction from string names on libraryItem.properties', () => {
    const stats = deriveArmorItemCombatStats({
      libraryItem: { properties: ['Damage Reduction'] },
    });
    expect(stats.damageReduction).toBe(1);
  });

  it('buildPlayArmorRowColumns shows "-" when stored DR is 0', () => {
    const cols = buildPlayArmorRowColumns({
      armorValue: 0,
      properties: [{ name: 'Damage Reduction', op_1_lvl: 2 }],
    });
    expect(cols.find((c) => c.key === 'dr')?.value).toBe('-');
  });
});
