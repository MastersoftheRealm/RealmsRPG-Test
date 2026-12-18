/**
 * Shared codex base / sub-skill parent markers (parent_skill_id / base_skill_id).
 * null/undefined = base skill; 0 = any-base sub-skill; other numbers = specific parent.
 */

type CodexSkillParentId = number | string | null | undefined;

type CodexSkillParentRef = {
  base_skill_id?: CodexSkillParentId;
};

/** True when the skill has no parent (null or undefined). `0` is not a base skill. */
export function isCodexBaseSkill(skill: CodexSkillParentRef): boolean {
  return skill.base_skill_id == null;
}

/** True when the skill has a parent id, including `0` (any-base sub-skill). */
export function isCodexSubSkill(skill: CodexSkillParentRef): boolean {
  return skill.base_skill_id != null;
}

/**
 * Parent base skill id when the sub-skill names one specific base.
 * Undefined for base skills and for any-base sub-skills (`0`).
 */
export function codexSpecificBaseSkillId(baseSkillId: CodexSkillParentId): string | undefined {
  if (baseSkillId == null) return undefined;
  if (Number(baseSkillId) === 0) return undefined;
  return String(baseSkillId);
}
