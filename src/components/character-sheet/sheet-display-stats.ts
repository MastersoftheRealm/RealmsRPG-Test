import { calculateAllStats } from '@/lib/game/calculations';
import {
  applyTempModifiersToDisplayStats,
  getEffectiveAbilities,
  shouldApplyAbilityTempsToResourceMaxima,
} from '@/lib/character/temp-modifiers';
import type { CharacterSheetStats } from '@/app/(detail)/characters/[id]/character-sheet-utils';
import type { Character } from '@/types';
import type { CoreRulesMap } from '@/types/core-rules';

export function computeSheetDisplayStats(input: {
  character: Character;
  calculatedStats: CharacterSheetStats | null;
  rules?: Partial<CoreRulesMap> | undefined;
}) {
  const { character, calculatedStats, rules } = input;
  const tempModifiers = character.tempModifiers;
  // Ability temps always cascade into speed/evasion (and thus crit via armor quick-ref).
  // Resource maxima only follow ability temps when the Abilities toggle is on (ADR-0006).
  const effectiveAbilities = getEffectiveAbilities(character.abilities, tempModifiers);
  const cascaded = calculateAllStats({ ...character, abilities: effectiveAbilities }, rules);
  const baseStats = calculatedStats ?? cascaded;
  const withAbilityCascade = {
    ...baseStats,
    speed: cascaded.speed,
    evasion: cascaded.evasion,
  };
  const resourceOverride = shouldApplyAbilityTempsToResourceMaxima(tempModifiers)
    ? {
        maxHealth: cascaded.maxHealth,
        maxEnergy: cascaded.maxEnergy,
        terminal: cascaded.terminal,
      }
    : undefined;
  return applyTempModifiersToDisplayStats(withAbilityCascade, tempModifiers, resourceOverride);
}
