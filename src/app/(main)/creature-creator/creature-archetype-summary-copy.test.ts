import { describe, expect, it } from 'vitest';
import { buildCreatureArchetypeSummarySubtitle } from './creature-archetype-summary-copy';

describe('buildCreatureArchetypeSummarySubtitle', () => {
  it('uses a single proficiency line for power or martial', () => {
    expect(buildCreatureArchetypeSummarySubtitle('power', 2, 0)).toBe('+2 Proficiency');
    expect(buildCreatureArchetypeSummarySubtitle('martial', 0, 3)).toBe('+3 Proficiency');
  });

  it('splits powered-martial allocation with capitalization', () => {
    expect(buildCreatureArchetypeSummarySubtitle('powered-martial', 2, 1)).toBe(
      '+2 Power Prof. · +1 Martial Prof.',
    );
  });
});
