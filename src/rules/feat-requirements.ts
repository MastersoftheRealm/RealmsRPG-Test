/**
 * Feat Requirement Checking — Single Source of Truth
 * ===================================================
 * Shared logic for determining whether a character (or creator draft) meets a
 * feat's requirements (level, ability/defense, skill, martial ability, speed,
 * and leveled-feat prerequisites).
 *
 * Used by:
 * - Character creator Feats step (`feats-step.tsx`)
 * - Character sheet Add Feat modal (`add-feat-modal.tsx`)
 * - Creature creator Add Feat modal (`AddCreatureFeatModal.tsx`)
 * - Codex feats tab character filter (`CodexFeatsTab.tsx`)
 *
 * Keep all feat-qualification logic here so the creator, sheet, and codex stay
 * in sync — "learn once, use forever".
 */

import {
  isAbilityName,
  type Abilities,
  type AbilityName,
  type DefenseName,
} from '@/types/abilities';
import type { DefenseSkills } from '@/types/skills';
import type { CharacterTempModifiers } from '@/types/character';
import {
  applyTempModifier,
  getDefenseTempModifier,
  getEffectiveAbilities,
  getSkillTempModifier,
} from '@/lib/character/temp-modifiers';
import { calculateDefenses, calculateSpeed } from './calculations';
import { getSkillBonusForFeatRequirement, type CodexSkillForFeat } from './formulas';
import { getFeatFamilyId, getFeatLevel, formatFeatName } from './leveled-feats';
import { DEFAULT_DEFENSE_SKILLS } from '@/types/skills';

/** Character level required for an untagged feat: 2 × feat level (GAME_RULES Half Pattern). */
export function characterLevelRequiredForFeatLevel(featLevel: number): number {
  return featLevel * 2;
}

/** Proficient skill allocation row used by feat requirement checks (sheet rows may include chosen ability). */
export type FeatRequirementSkillAllocation = {
  prof?: boolean | undefined;
  val?: number | undefined;
  ability?: string | undefined;
};

export type FeatRequirementSkillArrayRow = {
  id?: string | number | undefined;
  name?: string | undefined;
  skill_val?: number | undefined;
  prof?: boolean | undefined;
  ability?: string | undefined;
};

/** Minimal feat shape needed for requirement checks (structurally compatible with codex Feat). */
export interface FeatForRequirement {
  id: string | number;
  name?: string | undefined;
  lvl_req?: number | undefined;
  ability_req?: string[] | undefined;
  abil_req_val?: number[] | undefined;
  skill_req?: Array<string | number> | undefined;
  skill_req_val?: number[] | undefined;
  mart_abil_req?: number | string | undefined;
  speed_req?: number | undefined;
  feat_lvl?: number | undefined;
  base_feat_id?: string | undefined;
}

/** Minimal character/draft shape needed for requirement checks. */
export interface CharacterForFeatRequirement {
  level?: number | undefined;
  abilities?: Partial<Abilities> | undefined;
  /** Character: Record<id, { prof, val, ability? }>; Draft: Record<id, value (number)>; legacy: array. */
  skills?:
    | Record<string, number | FeatRequirementSkillAllocation>
    | FeatRequirementSkillArrayRow[]
    | null
    | undefined;
  /** Canonical defense allocation field. */
  defenseVals?: Partial<DefenseSkills> | null | undefined;
  /** @deprecated legacy defense field, still honored for old saves/drafts. */
  defenseSkills?: Partial<DefenseSkills> | null | undefined;
  /** Martial ability (top-level on saved characters). */
  mart_abil?: number | string | undefined;
  /** Base speed (default 6). */
  speedBase?: number | undefined;
  /** Creator draft nests martial ability under archetype. */
  archetype?: { mart_abil?: number | string | undefined } | null | undefined;
  /** Selected/owned feats — used for leveled-feat prerequisite checks. */
  feats?: Array<{ id?: string | number | undefined; name?: string | undefined }> | null | undefined;
  archetypeFeats?:
    | Array<{ id?: string | number | undefined; name?: string | undefined }>
    | null
    | undefined;
}

export interface FeatRequirementResult {
  met: boolean;
  /** All failing reasons joined; undefined when met. */
  reason?: string | undefined;
  /** Individual failing reasons. */
  reasons: string[];
}

function normalizeReqKey(input: string): string {
  return String(input ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

function isAbilityReqKey(key: string): key is AbilityName {
  return isAbilityName(key);
}

type DefenseReqKey =
  | 'might'
  | 'fortitude'
  | 'reflex'
  | 'discernment'
  | 'mentalFortitude'
  | 'resolve';

function toDefenseReqKey(key: string): DefenseReqKey | null {
  if (key === 'might') return 'might';
  if (key === 'fortitude') return 'fortitude';
  if (key === 'reflex' || key === 'reflexes') return 'reflex';
  if (key === 'discernment') return 'discernment';
  if (key === 'mentalfortitude') return 'mentalFortitude';
  if (key === 'resolve') return 'resolve';
  return null;
}

/** Id of the previous-level feat required to take this feat. Null if level 1 or no base. */
function getPreviousLevelFeatId(
  feat: FeatForRequirement,
  allFeats: FeatForRequirement[],
): string | null {
  const level = getFeatLevel(feat);
  if (level <= 1) return null;

  const familyId = getFeatFamilyId(feat);
  const byFamily = allFeats.find(
    (f) => getFeatFamilyId(f) === familyId && getFeatLevel(f) === level - 1,
  );
  if (byFamily) return String(byFamily.id);

  if (feat.base_feat_id) {
    const byBaseId = allFeats.find(
      (f) => String(f.id) === String(feat.base_feat_id) && getFeatLevel(f) === level - 1,
    );
    if (byBaseId) return String(byBaseId.id);
    // Legacy: level-2 rows stored the level-1 feat id in base_feat_id
    if (level === 2) {
      const legacy = allFeats.find((f) => String(f.id) === String(feat.base_feat_id));
      if (legacy && getFeatLevel(legacy) === 1) return String(legacy.id);
    }
  }

  return null;
}

/** Normalize a character's skills into the shape `getSkillBonusForFeatRequirement` expects. */
function normalizeSkills(
  skills: CharacterForFeatRequirement['skills'],
): Record<string, number | FeatRequirementSkillAllocation> {
  if (!skills) return {};
  if (Array.isArray(skills)) {
    const record: Record<string, FeatRequirementSkillAllocation> = {};
    skills.forEach((s) => {
      const id = s.id != null ? String(s.id) : '';
      const name = s.name != null ? String(s.name) : '';
      const entry: {
        prof?: boolean | undefined;
        val?: number | undefined;
        ability?: string | undefined;
      } = { prof: s.prof ?? false, val: s.skill_val ?? 0 };
      if (typeof s.ability === 'string' && s.ability.trim()) {
        entry.ability = s.ability.trim().toLowerCase();
      }
      if (id) record[id] = entry;
      if (name && name !== id) record[name] = entry;
    });
    return record;
  }
  return skills as Record<string, number | FeatRequirementSkillAllocation>;
}

function ownedFeatEntries(character: CharacterForFeatRequirement) {
  return [...(character.feats || []), ...(character.archetypeFeats || [])];
}

function ownsFeatId(character: CharacterForFeatRequirement, featId: string): boolean {
  return ownedFeatEntries(character).some(
    (entry) => String(entry.id ?? entry.name ?? '') === featId,
  );
}

/** Same family and a strictly higher rank. A level N feat replaces the ranks below it. */
function isUpgradeOf(candidate: FeatForRequirement, required: FeatForRequirement): boolean {
  return (
    getFeatFamilyId(candidate) === getFeatFamilyId(required) &&
    getFeatLevel(candidate) > getFeatLevel(required)
  );
}

/**
 * True when the character owns `required`, or owns a higher rank in its family.
 * Owning X+1 satisfies a requirement for X after X was replaced by the upgrade.
 */
function ownsFeatOrUpgrade(
  character: CharacterForFeatRequirement,
  required: FeatForRequirement,
  allFeats: FeatForRequirement[],
): boolean {
  const requiredId = String(required.id);
  return ownedFeatEntries(character).some((entry) => {
    const key = String(entry.id ?? entry.name ?? '');
    if (key !== '' && key === requiredId) return true;
    const ownedId = entry.id != null ? String(entry.id) : '';
    if (ownedId === '') return false;
    const catalog = allFeats.find((feat) => String(feat.id) === ownedId);
    return catalog != null && isUpgradeOf(catalog, required);
  });
}

/**
 * Check whether a character (or creator draft) meets a feat's requirements.
 *
 * Mirrors the character creator's feat filtering exactly: level, ability/defense,
 * skill (with proficiency), martial ability, speed, and leveled-feat prerequisites.
 *
 * @param feat - The feat to evaluate.
 * @param character - Character or draft stats.
 * @param skillsDb - Full codex skills (resolves base/sub skill and ability).
 * @param allFeats - All codex feats (resolves leveled-feat prerequisite chain).
 */
export function checkFeatRequirements(
  feat: FeatForRequirement,
  character: CharacterForFeatRequirement,
  skillsDb: CodexSkillForFeat[],
  allFeats: FeatForRequirement[],
): FeatRequirementResult {
  const reasons: string[] = [];
  const abilities = (character.abilities || {}) as Partial<Abilities>;
  const level = character.level ?? 1;

  // Level: hard `lvl_req` always wins. Otherwise character level must be
  // ≥ 2 × feat level (GAME_RULES "Half Pattern"). Feat rank 1 with no `lvl_req`
  // stays legal at character level 1 (2×1 would block every untagged L1 feat).
  if (feat.lvl_req != null) {
    if (feat.lvl_req > level) {
      reasons.push(`Requires level ${feat.lvl_req}`);
    }
  } else {
    const featLevel = getFeatLevel(feat);
    const minCharacterLevel = characterLevelRequiredForFeatLevel(featLevel);
    if (featLevel > 1 && level < minCharacterLevel) {
      reasons.push(`Requires character level ${minCharacterLevel}+ (feat level ${featLevel})`);
    }
  }

  // Ability / defense requirements
  if (feat.ability_req && feat.ability_req.length > 0) {
    const defenseVals: Partial<DefenseSkills> = {
      ...DEFAULT_DEFENSE_SKILLS,
      ...(character.defenseSkills || {}),
      ...(character.defenseVals || {}),
    };
    const { defenseBonuses } = calculateDefenses(abilities, defenseVals);
    feat.ability_req.forEach((abil, idx) => {
      const required = feat.abil_req_val?.[idx] ?? 0;
      const key = normalizeReqKey(abil);
      const defenseKey = toDefenseReqKey(key);
      const current = isAbilityReqKey(key)
        ? (abilities[key] ?? 0)
        : defenseKey
          ? (defenseBonuses[defenseKey] ?? 0)
          : 0;
      if (current < required) reasons.push(`Requires ${abil} ${required}+`);
    });
  }

  // Skill requirements: skill_req_val = required SKILL BONUS; proficiency required for all.
  if (feat.skill_req && feat.skill_req.length > 0) {
    const skillsForReq = normalizeSkills(character.skills);
    feat.skill_req.forEach((skillId, idx) => {
      const requiredBonus = feat.skill_req_val?.[idx] ?? 1;
      const skillName =
        skillsDb.find((s) => String(s.id) === String(skillId))?.name || String(skillId);
      const { bonus, proficient } = getSkillBonusForFeatRequirement(
        String(skillId),
        abilities,
        skillsForReq,
        skillsDb,
      );
      if (!proficient) reasons.push(`Requires proficiency in ${skillName}`);
      else if (bonus < requiredBonus)
        reasons.push(`Requires ${skillName} bonus ${requiredBonus}+ (yours: ${bonus})`);
    });
  }

  // Martial ability requirement
  const martAbil = character.mart_abil ?? character.archetype?.mart_abil;
  if (feat.mart_abil_req && martAbil !== feat.mart_abil_req) {
    reasons.push(`Requires ${feat.mart_abil_req} martial ability`);
  }

  // Speed requirement
  if (feat.speed_req != null && feat.speed_req > 0) {
    const speed = calculateSpeed(abilities.agility || 0, character.speedBase);
    if (speed < feat.speed_req) reasons.push(`Requires Speed ${feat.speed_req}+`);
  }

  // Leveled-feat prerequisite: the previous rank, or any higher rank in that family.
  // Upgrading replaces the lower rank, so owning X+1 satisfies a requirement for X.
  const prevLevelId = getPreviousLevelFeatId(feat, allFeats);
  if (prevLevelId) {
    const prevFeat = allFeats.find((f) => String(f.id) === prevLevelId);
    const satisfied = prevFeat
      ? ownsFeatOrUpgrade(character, prevFeat, allFeats)
      : ownsFeatId(character, prevLevelId);
    if (!satisfied) {
      const requiredName = prevFeat ? formatFeatName(prevFeat) : 'previous level';
      reasons.push(`Requires ${requiredName}`);
    }
  }

  return {
    met: reasons.length === 0,
    reason: reasons.length > 0 ? reasons.join(', ') : undefined,
    reasons,
  };
}

/** Map a saved character to the shape used by feat requirement checks. */
/** Red border on sheet feat rows whose real-stat requirements are not met (86e3jv9gz). */
export const SHEET_UNMET_FEAT_REQUIREMENT_ROW_CLASS = 'border-danger-300 dark:border-danger-600';

const DEFENSE_TEMP_KEYS: DefenseName[] = [
  'might',
  'fortitude',
  'reflex',
  'discernment',
  'mentalFortitude',
  'resolve',
];

/** Layer temp modifiers onto a feat-requirement character (abilities, defenses, skills). */
export function applyTempModifiersForFeatRequirements(
  character: CharacterForFeatRequirement,
  temps: CharacterTempModifiers | undefined,
): CharacterForFeatRequirement {
  if (!temps) return character;

  const abilities = getEffectiveAbilities((character.abilities || {}) as Abilities, temps);

  const defenseVals: Partial<DefenseSkills> = {
    ...(character.defenseVals || character.defenseSkills || {}),
  };
  DEFENSE_TEMP_KEYS.forEach((key) => {
    const delta = getDefenseTempModifier(temps, key);
    if (delta !== 0) {
      defenseVals[key] = applyTempModifier(defenseVals[key] ?? 0, delta);
    }
  });

  let skills = character.skills;
  if (temps.skills && skills && typeof skills === 'object' && !Array.isArray(skills)) {
    const next: Record<string, number | { prof?: boolean | undefined; val?: number | undefined }> =
      {};
    Object.entries(skills).forEach(([key, sk]) => {
      const delta = getSkillTempModifier(temps, key);
      if (delta === 0) {
        next[key] = sk;
        return;
      }
      if (typeof sk === 'number') {
        next[key] = applyTempModifier(sk, delta);
      } else if (sk && typeof sk === 'object' && 'val' in sk) {
        next[key] = { ...sk, val: applyTempModifier(sk.val ?? 0, delta) };
      } else {
        next[key] = sk;
      }
    });
    skills = next;
  }

  return {
    ...character,
    abilities,
    defenseVals,
    skills,
  };
}

export function characterToEffectiveFeatRequirementCharacter(
  character: import('@/types').Character,
): CharacterForFeatRequirement {
  return applyTempModifiersForFeatRequirements(
    characterToFeatRequirementCharacter(character),
    character.tempModifiers,
  );
}

/**
 * Warning copy for a sheet feat row when real values fail requirements.
 * Suppresses the flag when only temp modifiers (or other layered penalties) cause failure.
 */
export function getSheetFeatRequirementWarning(
  feat: FeatForRequirement,
  realCharacter: CharacterForFeatRequirement,
  skillsDb: CodexSkillForFeat[],
  allFeats: FeatForRequirement[],
  effectiveCharacter?: CharacterForFeatRequirement,
): string | undefined {
  const base = checkFeatRequirements(feat, realCharacter, skillsDb, allFeats);
  // Real values fail: flag even when a temp bonus makes the adjusted check pass.
  if (!base.met) return base.reason;
  // Real values pass. Withhold the flag when a temp modifier is the sole cause
  // of failure (the temp-adjusted check fails).
  if (effectiveCharacter) {
    const effective = checkFeatRequirements(feat, effectiveCharacter, skillsDb, allFeats);
    if (!effective.met) return undefined;
  }
  return undefined;
}

export function characterToFeatRequirementCharacter(
  character: import('@/types').Character,
): CharacterForFeatRequirement {
  const skillsRecord: Record<string, number | FeatRequirementSkillAllocation> = {};
  const rawSkills = character.skills as
    | Record<string, number | FeatRequirementSkillAllocation>
    | undefined;
  if (rawSkills) {
    Object.entries(rawSkills).forEach(([key, sk]) => {
      if (sk && typeof sk === 'object' && 'val' in sk) {
        const row: FeatRequirementSkillAllocation = {
          prof: sk.prof,
          val: sk.val,
        };
        if (typeof sk.ability === 'string' && sk.ability.trim()) {
          row.ability = sk.ability.trim().toLowerCase();
        }
        skillsRecord[key] = row;
      } else if (typeof sk === 'number') {
        // Pass the number through: `{ val: sk }` would drop `prof` and make every
        // skill-gated feat report "Requires proficiency" (readProficiency in formulas.ts
        // reads numeric allocations directly).
        skillsRecord[key] = sk;
      }
    });
  }
  return {
    level: character.level,
    abilities: character.abilities,
    defenseVals: character.defenseVals ?? character.defenseSkills,
    skills: skillsRecord,
    mart_abil: character.mart_abil ?? character.archetype?.mart_abil,
    speedBase: character.speedBase,
    archetype: character.archetype,
    feats: character.feats,
    archetypeFeats: character.archetypeFeats,
  };
}

/** Highest feat level in a family the character currently qualifies for. */
export function getMaxQualifiedFeatLevel(
  character: CharacterForFeatRequirement,
  family: FeatForRequirement[],
  codexSkills: CodexSkillForFeat[],
  allFeats: FeatForRequirement[],
): number {
  let max = 1;
  family.forEach((feat) => {
    const level = getFeatLevel(feat);
    const { met } = checkFeatRequirements(feat, character, codexSkills, allFeats);
    if (met) max = Math.max(max, level);
  });
  return max;
}
