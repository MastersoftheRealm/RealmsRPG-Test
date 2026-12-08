import { describe, expect, it } from 'vitest';
import { calculateStats } from '@/app/(detail)/characters/[id]/character-sheet-utils';
import type { Character } from '@/types';
import { computeSheetDisplayStats } from './sheet-display-stats';

describe('computeSheetDisplayStats', () => {
  it('applies evasion temp modifier to displayed evasion', () => {
    const baseCharacter = {
      level: 1,
      abilities: { agility: 0, strength: 0, vitality: 0, acuity: 0, intelligence: 0, charisma: 0 },
    } as Character;
    const calculatedStats = calculateStats(baseCharacter);

    const withoutTemp = computeSheetDisplayStats({
      character: baseCharacter,
      calculatedStats,
    }).evasion;
    const withTemp = computeSheetDisplayStats({
      character: {
        ...baseCharacter,
        tempModifiers: { evasion: 2 },
      },
      calculatedStats,
    }).evasion;

    expect(withTemp - withoutTemp).toBe(2);
  });
});
