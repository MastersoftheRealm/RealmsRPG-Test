import { describe, expect, it } from 'vitest';
import { codexSpecificBaseSkillId, isCodexBaseSkill, isCodexSubSkill } from './codex-base-skill';

describe('codex base-skill helpers', () => {
  it('null, undefined, 0, and 5', () => {
    expect(isCodexBaseSkill({ base_skill_id: null })).toBe(true);
    expect(isCodexBaseSkill({ base_skill_id: undefined })).toBe(true);
    expect(isCodexBaseSkill({ base_skill_id: 0 })).toBe(false);
    expect(isCodexBaseSkill({ base_skill_id: 5 })).toBe(false);

    expect(isCodexSubSkill({ base_skill_id: 0 })).toBe(true);
    expect(isCodexSubSkill({ base_skill_id: 5 })).toBe(true);
    expect(isCodexSubSkill({ base_skill_id: null })).toBe(false);
    expect(isCodexSubSkill({ base_skill_id: undefined })).toBe(false);

    expect(codexSpecificBaseSkillId(null)).toBeUndefined();
    expect(codexSpecificBaseSkillId(undefined)).toBeUndefined();
    expect(codexSpecificBaseSkillId(0)).toBeUndefined();
    expect(codexSpecificBaseSkillId(5)).toBe('5');
  });
});
