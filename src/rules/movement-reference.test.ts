import { describe, expect, it } from 'vitest';
import {
  climbSpeedSpaces,
  fallDamageDice,
  fallWeightCategoryKg,
  jumpHorizontalSpaces,
  jumpVerticalSpaces,
  swimSpeedSpaces,
} from './movement-reference';

describe('movement reference matches previous Notes tab formulas', () => {
  const upMin1 = (v: number) => Math.max(1, Math.ceil(v));

  it('jump, climb, and swim match the old inline math', () => {
    for (const strength of [-1, 0, 1, 2, 3]) {
      for (const agility of [-1, 0, 2, 4]) {
        expect(jumpHorizontalSpaces(strength, agility)).toBe(upMin1(Math.max(strength, agility)));
        expect(jumpVerticalSpaces(strength, agility)).toBe(upMin1(Math.max(strength, agility) / 2));
        expect(climbSpeedSpaces(strength)).toBe(upMin1(strength / 2));
      }
      expect(swimSpeedSpaces(strength, 2)).toBe(upMin1(Math.max(strength, 2) / 2));
    }
  });

  it('fall damage dice match the old inline math', () => {
    for (const weight of [1, 50, 200, 201, 400, 801, 2000]) {
      expect(fallWeightCategoryKg(weight)).toBe(Math.max(200, Math.ceil(weight / 200) * 200));
      expect(fallDamageDice(weight)).toBe(`${Math.min(Math.ceil(weight / 200) || 1, 4)}d4`);
    }
  });
});
