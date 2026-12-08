/**
 * Codex Utilities
 * ================
 * Trait/skill resolution helpers. Entity types live in `@/types/codex`.
 */

export type {
  CodexFeat,
  CodexSkill,
  PowerPart,
  TechniquePart,
  Part,
  ItemProperty,
  Feat,
  Skill,
  Species,
  Trait,
  CreatureFeat,
} from '@/types/codex';

import { findByNormalizedId } from '@/lib/utils';
import type { Trait } from '@/types/codex';

// =============================================================================
// Trait Resolution Utilities
// =============================================================================

export function resolveTraitIds(traitIds: (string | number)[], allTraits: Trait[]): Trait[] {
  if (!traitIds || !allTraits) return [];
  return traitIds.map((id) => {
    const trait = findByNormalizedId(allTraits, id);
    return trait || { id: String(id), name: String(id), description: 'Trait not found' };
  });
}
