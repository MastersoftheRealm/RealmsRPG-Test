import { describe, expect, it } from 'vitest';
import { formatCreatorPartEnergy } from './power-part-card';

describe('formatCreatorPartEnergy display (batch 14 / PR #734 follow-up)', () => {
  it('formats percentage multipliers, percentage options, and flat energy', () => {
    expect(formatCreatorPartEnergy(1.25, true, 'multiplier')).toBe('+25%');
    expect(formatCreatorPartEnergy(0.125, true, 'option')).toBe('+12.5%');
    expect(formatCreatorPartEnergy(0.875, true, 'multiplier')).toBe('-12.5%');
    expect(formatCreatorPartEnergy(4, false, 'multiplier')).toBe('4');
    expect(formatCreatorPartEnergy(2, false, 'option')).toBe('+2');
  });
});
