/** @vitest-environment happy-dom */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Skill } from '@/hooks';
import { isCodexBaseSkill } from '@/lib/game/codex-base-skill';
import { AdminSkillEditModal, EMPTY_SKILL_FORM } from './admin-skill-edit-modal';

vi.mock('./admin-codex-unsaved-leave-guard', () => ({
  useCodexEditorDraftDirty: () => false,
  useCodexEditorLeaveGuard: () => ({ prompt: null }),
}));

vi.mock('./admin-codex-source-field', () => ({
  AdminCodexSourceField: () => null,
}));

const codexSkills = [
  { id: '1', name: 'Athletics', base_skill_id: undefined },
  { id: '19', name: 'Harvest', base_skill_id: 0 },
] as Skill[];

const baseSkillOptions = (codexSkills as Skill[])
  .filter((s) => isCodexBaseSkill(s))
  .map((s) => ({ id: String(s.id), name: s.name }))
  .sort((a, b) => a.name.localeCompare(b.name));

describe('AdminSkillsTab parent dropdown options', () => {
  it('omits a parent-0 skill from the parent dropdown and keeps Any', () => {
    render(
      <AdminSkillEditModal
        isOpen
        onClose={() => {}}
        title="Edit Skill"
        copySourceName={null}
        editingId="19"
        form={EMPTY_SKILL_FORM}
        setForm={() => {}}
        abilityOptions={[]}
        baseSkillOptions={baseSkillOptions}
        saving={false}
        onSave={() => {}}
      />,
    );

    expect(screen.queryByRole('option', { name: 'Harvest' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Any base skill (id 0)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Athletics' })).toBeTruthy();
  });
});
