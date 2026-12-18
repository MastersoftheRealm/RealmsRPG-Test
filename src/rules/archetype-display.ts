import { calculateProficiency } from './formulas';
import type { Archetype, Character, CharacterArchetype } from '@/types';
import type { CoreRulesMap } from '@/types/core-rules';

const FORGE_ARCHETYPE_IDS = new Set(['power', 'martial', 'powered-martial']);

/** Id used to look up codex_archetypes (path id preferred). */
export function getArchetypeCodexLookupId(
  data: Pick<Character, 'archetypePathId' | 'archetype'> | undefined,
): string | undefined {
  if (!data) return undefined;
  const pathId = data.archetypePathId?.trim();
  if (pathId) return pathId;
  const archId = data.archetype?.id?.trim();
  if (archId && !FORGE_ARCHETYPE_IDS.has(archId)) return archId;
  return undefined;
}

function formatArchetypeCategoryName(type?: string): string | null {
  if (!type) return null;
  return type
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** Display name: codex path name, saved name, or formatted category type. */
export function resolveArchetypeDisplayName(
  data:
    | {
        archetypePathId?: string | undefined;
        archetype?:
          | {
              id?: string | undefined;
              name?: string | undefined;
              type?: string | undefined;
            }
          | undefined;
      }
    | undefined,
  codexNameById?: Map<string, string>,
): string | null {
  if (!data?.archetype?.type && !data?.archetype?.id && !data?.archetypePathId) return null;
  const lookupId = getArchetypeCodexLookupId(
    data as Pick<Character, 'archetypePathId' | 'archetype'>,
  );
  if (lookupId && codexNameById?.get(lookupId)) {
    return codexNameById.get(lookupId) ?? null;
  }
  if (data.archetype?.name) return data.archetype.name;
  return formatArchetypeCategoryName(data.archetype?.type);
}

/** Merge codex display fields onto character for UI (does not change saved lean id/type). */
export function mergeArchetypeFromCodex(
  character: Character,
  codexArchetype: Archetype | null | undefined,
): Character {
  if (!codexArchetype || !character.archetype) return character;

  const mergedArch: CharacterArchetype = {
    ...character.archetype,
    name: codexArchetype.name || character.archetype.name,
    description: codexArchetype.description ?? character.archetype.description,
    path_data: codexArchetype.path_data ?? character.archetype.path_data,
    archetype_ability: codexArchetype.archetype_ability ?? character.archetype.archetype_ability,
    secondary_ability: codexArchetype.secondary_ability ?? character.archetype.secondary_ability,
    power_prof_start: codexArchetype.power_prof_start ?? character.archetype.power_prof_start,
    martial_prof_start: codexArchetype.martial_prof_start ?? character.archetype.martial_prof_start,
    power_prof_level5: codexArchetype.power_prof_level5 ?? character.archetype.power_prof_level5,
    martial_prof_level5:
      codexArchetype.martial_prof_level5 ?? character.archetype.martial_prof_level5,
  };

  return { ...character, archetype: mergedArch };
}

/**
 * When proficiency cap rises on level-up (+1 every 5 levels), auto-assign the gain to the
 * side that already holds every spent point. Mixed splits (both sides > 0) are left to the player.
 */
export function applyProficiencyGainForLevelUp(
  character: Character,
  oldLevel: number,
  newLevel: number,
  rules?: Partial<CoreRulesMap>,
): { pow_prof: number; mart_prof: number } | null {
  if (newLevel <= oldLevel) return null;

  const oldCap = calculateProficiency(oldLevel, false, rules);
  const newCap = calculateProficiency(newLevel, false, rules);
  const gained = newCap - oldCap;
  if (gained <= 0) return null;

  const currentMart = character.mart_prof ?? character.martialProficiency ?? 0;
  const currentPow = character.pow_prof ?? character.powerProficiency ?? 0;

  if (currentMart > 0 && currentPow === 0) {
    return { mart_prof: currentMart + gained, pow_prof: 0 };
  }
  if (currentPow > 0 && currentMart === 0) {
    return { pow_prof: currentPow + gained, mart_prof: 0 };
  }
  return null;
}

/**
 * When proficiency cap falls on level-down (+1 every 5 levels), undo the same auto-assign
 * that {@link applyProficiencyGainForLevelUp} applied on the way up. Mixed splits are unchanged.
 */
export function applyProficiencyLossForLevelDown(
  character: Character,
  oldLevel: number,
  newLevel: number,
  rules?: Partial<CoreRulesMap>,
): { pow_prof: number; mart_prof: number } | null {
  if (newLevel >= oldLevel) return null;

  const oldCap = calculateProficiency(oldLevel, false, rules);
  const newCap = calculateProficiency(newLevel, false, rules);
  const lost = oldCap - newCap;
  if (lost <= 0) return null;

  const currentMart = character.mart_prof ?? character.martialProficiency ?? 0;
  const currentPow = character.pow_prof ?? character.powerProficiency ?? 0;

  if (currentMart > 0 && currentPow === 0) {
    return { mart_prof: Math.max(0, currentMart - lost), pow_prof: 0 };
  }
  if (currentPow > 0 && currentMart === 0) {
    return { pow_prof: Math.max(0, currentPow - lost), mart_prof: 0 };
  }
  return null;
}

/** Level-down: reverse pure-side auto-assign from milestone proficiency only. */
export function applyLevelDownProficiencyUpdates(
  character: Character,
  oldLevel: number,
  newLevel: number,
  _pathArchetype?: CharacterArchetype | null,
  rules?: Partial<CoreRulesMap>,
): { pow_prof: number; mart_prof: number } | null {
  return applyProficiencyLossForLevelDown(character, oldLevel, newLevel, rules);
}

/** Level-up: pure-side auto-assign, then admin level-5 path floors (if any). */
export function applyLevelUpProficiencyUpdates(
  character: Character,
  oldLevel: number,
  newLevel: number,
  pathArchetype?: CharacterArchetype | null,
  rules?: Partial<CoreRulesMap>,
): { pow_prof: number; mart_prof: number } | null {
  const autoAssign = applyProficiencyGainForLevelUp(character, oldLevel, newLevel, rules);
  const interim = autoAssign ? { ...character, ...autoAssign } : character;
  const pathFloor = applyPathProficiencyForLevel(interim, newLevel, pathArchetype);

  const currentMart = character.mart_prof ?? character.martialProficiency ?? 0;
  const currentPow = character.pow_prof ?? character.powerProficiency ?? 0;
  const nextMart = pathFloor?.mart_prof ?? autoAssign?.mart_prof ?? currentMart;
  const nextPow = pathFloor?.pow_prof ?? autoAssign?.pow_prof ?? currentPow;

  if (nextMart === currentMart && nextPow === currentPow) return null;
  return { mart_prof: nextMart, pow_prof: nextPow };
}

/** When a path character reaches level 5+, apply admin level-5 prof targets if set (floor, not override higher values). */
export function applyPathProficiencyForLevel(
  character: Character,
  newLevel: number,
  pathArchetype?: CharacterArchetype | null,
): { pow_prof: number; mart_prof: number } | null {
  if (newLevel < 5) return null;
  if (!character.archetypePathId?.trim()) return null;

  const arch = pathArchetype ?? character.archetype;
  const powTarget = arch?.power_prof_level5;
  const martTarget = arch?.martial_prof_level5;
  const hasPowTarget = powTarget != null && powTarget > 0;
  const hasMartTarget = martTarget != null && martTarget > 0;
  if (!hasPowTarget && !hasMartTarget) return null;

  const currentPow = character.pow_prof ?? character.powerProficiency ?? 0;
  const currentMart = character.mart_prof ?? character.martialProficiency ?? 0;
  const nextPow = hasPowTarget ? Math.max(currentPow, powTarget!) : currentPow;
  const nextMart = hasMartTarget ? Math.max(currentMart, martTarget!) : currentMart;

  if (nextPow === currentPow && nextMart === currentMart) return null;
  return { pow_prof: nextPow, mart_prof: nextMart };
}
