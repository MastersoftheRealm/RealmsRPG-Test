import { describe, expect, it, vi } from 'vitest';
import { getGameRulesFallback } from '@/hooks/use-game-rules';
import { calculateArmamentProficiency } from '@/lib/game/formulas';
import { mergeCoreRules } from '@/lib/game/merge-core-rules';

describe('mergeCoreRules ARMAMENT_PROFICIENCY guard', () => {
  it('keeps a non-empty fallback table when DB sends an empty armament table', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = mergeCoreRules(
      { ARMAMENT_PROFICIENCY: { table: [] } },
      getGameRulesFallback(),
    );

    expect(result.ARMAMENT_PROFICIENCY.table.length).toBeGreaterThan(0);
    expect(calculateArmamentProficiency(2, result)).toBe(12);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('ARMAMENT_PROFICIENCY'),
    );

    warn.mockRestore();
  });
});