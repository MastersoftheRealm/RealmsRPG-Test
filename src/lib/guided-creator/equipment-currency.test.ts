import { describe, expect, it } from 'vitest';
import {
  computeRemainingCurrency,
  computeSpentCurrency,
  computeStartingCurrency,
  resolveItemUnitCost,
  resolveRefUnitCost,
} from '@/lib/guided-creator/equipment-currency';
import { calculateCurrencyCostAndRarity } from '@/lib/calculators/item-calc';
import { CHARACTER_STARTING_CURRENCY, CREATURE_CONSTANTS } from '@/lib/game/constants';

describe('equipment-currency', () => {
  it('computeStartingCurrency matches level-1 budget and rounds up at the end', () => {
    expect(computeStartingCurrency(1)).toBe(CHARACTER_STARTING_CURRENCY);
    expect(computeStartingCurrency(1)).toBe(200);
    expect(computeStartingCurrency(2)).toBe(290);
    expect(computeStartingCurrency(5)).toBe(885);
    expect(computeStartingCurrency(3)).toBe(
      Math.ceil(CHARACTER_STARTING_CURRENCY * CREATURE_CONSTANTS.CURRENCY_GROWTH ** 2),
    );
  });

  it('spent / remaining currency use quantity × unit cost', () => {
    const spent = computeSpentCurrency([
      { cost: 40, quantity: 2 },
      { gold_cost: 5, quantity: 3 },
    ]);
    expect(spent).toBe(95);
    expect(computeRemainingCurrency(200, spent)).toBe(105);
  });

  it('uses explicit display gold_cost / currency (not property C sum)', () => {
    expect(resolveItemUnitCost({ gold_cost: 40, costs: { totalCurrency: 2 } })).toBe(40);
    expect(resolveItemUnitCost({ currency: 25, costs: { totalCurrency: 1 } })).toBe(25);
  });

  it('converts costs.totalCurrency + totalIP to market Currency (Library GLR protocol)', () => {
    const expected = calculateCurrencyCostAndRarity(2, 2).currencyCost;
    expect(
      resolveItemUnitCost({
        costs: { totalCurrency: 2, totalIP: 2 },
      }),
    ).toBe(expected);
    expect(expected).toBeGreaterThan(2);
  });

  it('resolveRefUnitCost converts official costs to market Currency', () => {
    const expected = calculateCurrencyCostAndRarity(1, 1).currencyCost;
    const cost = resolveRefUnitCost(
      { id: 'axe-1' },
      [{ id: 'axe-1', costs: { totalCurrency: 1, totalIP: 1 } }],
      [],
    );
    expect(cost).toBe(expected);
  });

  it('resolveRefUnitCost prefers codex display currency field', () => {
    const cost = resolveRefUnitCost(
      { id: 'rope' },
      [],
      [{ id: 'rope', type: 'equipment', currency: 5, gold_cost: 5 }],
    );
    expect(cost).toBe(5);
  });

  it('resolveRefUnitCost calculates codex armament currency from properties (1dfe8wf3xew)', () => {
    const propertiesDb = [
      {
        id: 1,
        name: 'Sharp',
        description: '',
        base_c: 2,
        op_1_c: 0,
        base_ip: 2,
        op_1_ip: 0,
        base_tp: 4,
      },
    ];
    const cost = resolveRefUnitCost(
      { id: 'blade' },
      [],
      [
        {
          id: 'blade',
          type: 'weapon',
          currency: 5,
          gold_cost: 5,
          properties: [{ name: 'Sharp', op_1_lvl: 0 }],
        },
      ],
      propertiesDb,
    );
    expect(cost).toBe(31);
    expect(cost).not.toBe(5);
  });
});
