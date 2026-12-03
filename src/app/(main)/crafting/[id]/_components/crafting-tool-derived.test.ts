import { describe, expect, it } from 'vitest';
import { resolveLiveCraftingPowerRef } from './crafting-tool-derived';

describe('resolveLiveCraftingPowerRef saved fallback', () => {
  it('floors saved powerRef.energyCost 0 when the power is gone from the library', () => {
    const ref = {
      source: 'library' as const,
      id: 'gone-power',
      name: 'Archived Spark',
      energyCost: 0,
    };
    const resolved = resolveLiveCraftingPowerRef(true, ref, []);
    expect(resolved?.energyCost).toBe(1);
  });
});