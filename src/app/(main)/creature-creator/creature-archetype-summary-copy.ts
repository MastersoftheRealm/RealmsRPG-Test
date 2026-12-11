import type { ArchetypeType } from '@/components/creator';
import { formatModifier } from '@/components/patterns/list/creature-stat-block-helpers';

/** Sidebar quick-reference line under the archetype label (creature creator). */
export function buildCreatureArchetypeSummarySubtitle(
  archetypeType: ArchetypeType,
  powerProficiency: number,
  martialProficiency: number,
): string {
  if (archetypeType === 'power') {
    return `${formatModifier(powerProficiency)} Proficiency`;
  }
  if (archetypeType === 'martial') {
    return `${formatModifier(martialProficiency)} Proficiency`;
  }
  return `${formatModifier(powerProficiency)} Power Prof. · ${formatModifier(martialProficiency)} Martial Prof.`;
}
