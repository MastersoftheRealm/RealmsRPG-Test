import { describe, expect, it } from 'vitest';
import { PART_IDS } from '@/lib/id-constants';
import { deriveArea, formatAreaForDisplay } from '@/lib/calculators/power-calc';
import { powerCreatorSummaryArea } from '@/app/(main)/power-creator/power-creator-from-shared';

describe('power creator area summary (86e3jwt6c)', () => {
  it('formats a stored area level on the summary', () => {
    expect(formatAreaForDisplay('cone', 3)).toBe('Level 3 Cone');
    expect(
      powerCreatorSummaryArea({
        area: { type: 'cone', level: 3 },
        fallback: 'Cone',
      }),
    ).toBe('Level 3 Cone');
    expect(
      powerCreatorSummaryArea({
        area: { type: 'none', level: 1 },
        inheritedLabel: 'Level 2 Sphere',
        inheritedOverridden: false,
        fallback: '1 target',
      }),
    ).toBe('Level 2 Sphere');
    expect(
      powerCreatorSummaryArea({
        area: { type: 'none', level: 1 },
        fallback: '1 target',
      }),
    ).toBe('1 target');
  });

  it('reads the level from the area part option', () => {
    expect(
      deriveArea([{ id: PART_IDS.SPHERE_OF_EFFECT, name: 'Sphere of Effect', op_1_lvl: 0 }]),
    ).toBe('Level 1 Sphere');
    expect(deriveArea([{ id: PART_IDS.LINE_OF_EFFECT, name: 'Line of Effect', op_1_lvl: 4 }])).toBe(
      'Level 5 Line',
    );
    expect(deriveArea([])).toBe('1 target');
  });
});
