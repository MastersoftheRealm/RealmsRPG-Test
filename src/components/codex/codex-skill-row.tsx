'use client';

import type { ReactNode } from 'react';
import { GridListRow } from '@/components/patterns';
import type { Skill } from '@/hooks';
import { codexSpecificBaseSkillId, isCodexSubSkill } from '@/lib/game/codex-base-skill';
import { getSkillExtraDescriptionDetailSections } from '@/lib/skill-extra-descriptions';
import { SKILL_GRID_COLUMNS, formatSkillAbilityList } from '@/lib/codex/skill-list';

export function CodexSkillRow({
  skill,
  skillIdToName,
  rightSlot,
  rightSlotWidth,
  variant = 'codex',
  nameChipLabels,
}: {
  skill: Skill;
  skillIdToName: Map<string, string>;
  rightSlot?: ReactNode | undefined;
  rightSlotWidth?: string | undefined;
  variant?: 'codex' | 'admin' | undefined;
  nameChipLabels?: string[] | undefined;
}) {
  const isSubSkill = isCodexSubSkill(skill);
  const baseSkillName =
    isSubSkill && codexSpecificBaseSkillId(skill.base_skill_id) === undefined
      ? 'Any'
      : isSubSkill
        ? skillIdToName.get(String(codexSpecificBaseSkillId(skill.base_skill_id))) || '-'
        : '-';

  const descriptionParts: string[] = [];
  if (skill.description?.trim()) descriptionParts.push(skill.description.trim());
  if (variant === 'codex' && isSubSkill) descriptionParts.push(`Sub-skill of: ${baseSkillName}`);
  const description = descriptionParts.length > 0 ? descriptionParts.join('\n\n') : undefined;
  const detailSections = variant === 'codex' ? getSkillExtraDescriptionDetailSections(skill) : [];
  const displayName = variant === 'codex' && isSubSkill ? `↳ ${skill.name}` : skill.name;
  const nameChips = nameChipLabels?.length ? nameChipLabels.map((label) => ({ label })) : undefined;

  return (
    <GridListRow
      id={skill.id}
      name={displayName}
      description={variant === 'codex' ? description : skill.description || ''}
      gridColumns={SKILL_GRID_COLUMNS}
      columns={[
        { key: 'Ability', value: formatSkillAbilityList(skill.ability), highlight: false },
        { key: 'Base Skill', value: baseSkillName, highlight: variant === 'codex' && isSubSkill },
      ]}
      detailSections={detailSections.length > 0 ? detailSections : undefined}
      badges={nameChips}
      showBadgesInName={Boolean(nameChips)}
      rightSlot={rightSlot}
      rightSlotWidth={rightSlotWidth}
    />
  );
}
