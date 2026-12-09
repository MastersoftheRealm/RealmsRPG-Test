/**
 * Add Sub-Skill Modal
 * ===================
 * Shared modal for adding sub-skills from Codex.
 * Used by: character sheet, character creator (SkillsAllocationPage).
 * Unified with other add modals: uses UnifiedSelectionModal + GridListRow.
 * Features:
 * - Shows sub-skills (base_skill_id !== undefined), excludes already-added by name
 * - If base skill is not in character's list, auto-adds it unproficiently (autoAddBaseSkill)
 * - For "any base skill" sub-skills (base_skill_id === 0), footer shows base skill selector
 * - Search, Ability and Base Skill filters, sortable list
 */

'use client';

import { useState, useMemo, useCallback } from 'react';
import { Alert, Button, Select } from '@/components/ui';
import { guidedNavPreviousClassName } from '@/components/patterns/guided-choice/guided-nav-button-styles';
import {
  UnifiedSelectionModal,
  type SelectableItem,
} from '@/components/patterns/select/unified-selection-modal';
import { useCodexSkills, type Skill } from '@/hooks';
import { isDefined } from '@/lib/utils';
import { ABILITY_FILTER_OPTIONS } from '@/lib/constants/skills';
import { formatSkillAbilityList, ADD_SUB_SKILL_HEADER_COLUMNS } from '@/lib/codex/skill-list';
import {
  codexSpecificBaseSkillId,
  isCodexBaseSkill,
  isCodexSubSkill,
} from '@/lib/game/codex-base-skill';
import { getSkillExtraDescriptionDetailSections } from '@/lib/skill-extra-descriptions';
import type { ChipData } from '@/components/patterns/list/grid-list-row';

export interface CharacterSkillForSubModal {
  id?: string | undefined;
  name: string;
  prof?: boolean | undefined;
}

export interface AddSubSkillModalProps {
  isOpen: boolean;
  onClose: () => void;
  characterSkills: CharacterSkillForSubModal[];
  existingSkillNames: string[];
  onAdd: (
    skills: Array<
      Skill & { selectedBaseSkillId?: string | undefined; autoAddBaseSkill?: Skill | undefined }
    >,
  ) => void;
  /** Optional shallower layer hop (e.g. guided L3 → L2 base skills). */
  shallowerLayerLabel?: string | undefined;
  onShallowerLayer?: (() => void) | undefined;
}

export function AddSubSkillModal({
  isOpen,
  onClose,
  characterSkills,
  existingSkillNames,
  onAdd,
  shallowerLayerLabel,
  onShallowerLayer,
}: AddSubSkillModalProps) {
  const { data: allSkills = [], isLoading: loading, error: fetchError } = useCodexSkills();
  const [abilityFilter, setAbilityFilter] = useState('');
  const [baseSkillFilter, setBaseSkillFilter] = useState('');
  const [anyBaseSkillSelections, setAnyBaseSkillSelections] = useState<Record<string, string>>({});

  const skillById = useMemo(() => {
    return allSkills.reduce(
      (acc: Record<string, Skill>, skill: Skill) => {
        acc[skill.id] = skill;
        return acc;
      },
      {} as Record<string, Skill>,
    );
  }, [allSkills]);

  const allBaseSkills = useMemo(() => {
    return allSkills
      .filter((s: Skill) => isCodexBaseSkill(s))
      .map((s: Skill) => ({ id: s.id, name: s.name }))
      .sort((a: { id: string; name: string }, b: { id: string; name: string }) =>
        String(a.name ?? '').localeCompare(String(b.name ?? '')),
      );
  }, [allSkills]);

  const existingSkillNamesLower = useMemo(
    () => new Set(existingSkillNames.map((n) => String(n ?? '').toLowerCase())),
    [existingSkillNames],
  );

  const hasBaseSkill = useCallback(
    (baseSkillId: string | number) => {
      const baseSkill = skillById[String(baseSkillId)];
      if (!baseSkill) return false;
      return characterSkills.some(
        (cs) =>
          String(cs.name ?? '').toLowerCase() === String(baseSkill.name ?? '').toLowerCase() ||
          cs.id === baseSkill.id,
      );
    },
    [characterSkills, skillById],
  );

  const allSubSkills = useMemo(() => {
    return allSkills.filter((skill: Skill) => isCodexSubSkill(skill));
  }, [allSkills]);

  const baseSkillOptions = useMemo(() => {
    const baseSkillIds = new Set<string>();
    allSubSkills.forEach((skill: Skill) => {
      const parentId = codexSpecificBaseSkillId(skill.base_skill_id);
      if (parentId) baseSkillIds.add(parentId);
    });
    return Array.from(baseSkillIds)
      .map((id) => skillById[id])
      .filter(isDefined)
      .map((s) => ({ id: s.id, name: s.name }))
      .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')));
  }, [allSubSkills, skillById]);

  // Filter state seeds empty; parents remount while the modal is open.

  const filteredSkills = useMemo(() => {
    return allSubSkills.filter((skill: Skill) => {
      const nameLower = String(skill.name ?? '').toLowerCase();
      if (existingSkillNamesLower.has(nameLower)) return false;

      if (abilityFilter) {
        const skillAbilities = skill.ability?.split(',').map((a) => a.trim().toLowerCase()) || [];
        if (!skillAbilities.includes(abilityFilter.toLowerCase())) return false;
      }

      if (baseSkillFilter) {
        const parentId = codexSpecificBaseSkillId(skill.base_skill_id);
        if (!parentId) return false;
        if (parentId !== baseSkillFilter) return false;
      }

      return true;
    });
  }, [allSubSkills, existingSkillNamesLower, abilityFilter, baseSkillFilter]);

  const items: SelectableItem[] = useMemo(() => {
    return filteredSkills.map((skill: Skill) => {
      const isAnyBaseSkill =
        isCodexSubSkill(skill) && codexSpecificBaseSkillId(skill.base_skill_id) === undefined;
      const specificParent = codexSpecificBaseSkillId(skill.base_skill_id);
      const baseSkill = specificParent ? skillById[specificParent] : null;
      const baseSkillName = isAnyBaseSkill ? 'Any' : (baseSkill?.name ?? 'Unknown');
      const abilityDisplay = formatSkillAbilityList(skill.ability);
      const detailSections = getSkillExtraDescriptionDetailSections(skill);
      const chips: ChipData[] = (detailSections[0]?.chips ?? []).map((c) => ({
        name: c.name,
        description: c.description,
        category: 'default',
      }));

      return {
        id: skill.id,
        name: skill.name,
        description:
          [skill.description, `Base: ${baseSkillName}`].filter(Boolean).join(' · ') || undefined,
        columns: [
          { key: 'ability', value: abilityDisplay, align: 'center' as const },
          { key: 'base', value: baseSkillName, align: 'center' as const },
        ],
        detailSections:
          detailSections.length > 0
            ? detailSections.map((s) => ({ label: s.label, chips: s.chips as ChipData[] }))
            : undefined,
        chips: chips.length > 0 ? chips : undefined,
        warningMessage:
          !isAnyBaseSkill && specificParent && !hasBaseSkill(specificParent)
            ? `Will add ${baseSkillName}`
            : undefined,
        data: skill,
      };
    });
  }, [filteredSkills, skillById, hasBaseSkill]);

  const handleBaseSkillSelect = useCallback((subSkillId: string, baseSkillId: string) => {
    setAnyBaseSkillSelections((prev) => ({ ...prev, [subSkillId]: baseSkillId }));
  }, []);

  const handleConfirm = useCallback(
    (selectedItems: SelectableItem[]) => {
      if (selectedItems.length === 0) return;

      const skillsWithBase = selectedItems.map((item) => {
        const skill = item.data as Skill;
        const isAnyBase =
          isCodexSubSkill(skill) && codexSpecificBaseSkillId(skill.base_skill_id) === undefined;
        const baseSkillId = isAnyBase
          ? anyBaseSkillSelections[skill.id]
          : codexSpecificBaseSkillId(skill.base_skill_id);
        const needsBaseSkill = baseSkillId && !hasBaseSkill(baseSkillId);
        const autoAddBaseSkill = needsBaseSkill ? skillById[baseSkillId] : undefined;

        return {
          ...skill,
          selectedBaseSkillId: isAnyBase ? anyBaseSkillSelections[skill.id] : undefined,
          autoAddBaseSkill,
        };
      });

      onAdd(skillsWithBase);
      onClose();
    },
    [anyBaseSkillSelections, hasBaseSkill, skillById, onAdd, onClose],
  );

  const footerExtra = useCallback(
    (selectedItems: SelectableItem[]) => {
      const selectedAnyBase = selectedItems.filter(
        (item) =>
          isCodexSubSkill(item.data as Skill) &&
          codexSpecificBaseSkillId((item.data as Skill).base_skill_id) === undefined,
      );
      const anyBaseUi =
        selectedAnyBase.length === 0 ? null : (
          <div className="space-y-2">
            {selectedAnyBase.map((item) => {
              const skill = item.data as Skill;
              return (
                <div
                  key={skill.id}
                  className="rounded-lg border border-border-light bg-surface-alt p-3 dark:bg-surface"
                >
                  <label className="mb-2 block text-sm font-medium text-text-primary">
                    Choose base Skill for <span className="font-semibold">{skill.name}</span>:
                  </label>
                  <Select
                    value={anyBaseSkillSelections[skill.id] ?? ''}
                    onChange={(e) => handleBaseSkillSelect(skill.id, e.target.value)}
                    options={[
                      { value: '', label: 'Select a base Skill...' },
                      ...allBaseSkills.map((s) => ({ value: s.id, label: s.name })),
                    ]}
                  />
                </div>
              );
            })}
          </div>
        );

      const shallowerNav =
        shallowerLayerLabel && onShallowerLayer ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onShallowerLayer}
            className={guidedNavPreviousClassName}
          >
            {shallowerLayerLabel}
          </Button>
        ) : null;

      if (!shallowerNav && !anyBaseUi) return null;
      return (
        <div className="space-y-3">
          {shallowerNav}
          {anyBaseUi}
        </div>
      );
    },
    [
      anyBaseSkillSelections,
      allBaseSkills,
      handleBaseSkillSelect,
      shallowerLayerLabel,
      onShallowerLayer,
    ],
  );

  const confirmDisabled = useCallback(
    (selectedItems: SelectableItem[]) => {
      const anyBase = selectedItems.filter(
        (item) =>
          isCodexSubSkill(item.data as Skill) &&
          codexSpecificBaseSkillId((item.data as Skill).base_skill_id) === undefined,
      );
      return anyBase.some((item) => !anyBaseSkillSelections[(item.data as Skill).id]);
    },
    [anyBaseSkillSelections],
  );

  const filterContent = (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-2">
        <label className="text-sm font-medium text-text-secondary">Ability:</label>
        <select
          value={abilityFilter}
          onChange={(e) => setAbilityFilter(e.target.value)}
          className="rounded-lg border border-border-light bg-surface px-3 py-1.5 text-sm text-text-primary focus:ring-2 focus:ring-primary-outline-border focus:outline-none dark:border-border dark:bg-surface-alt"
          aria-label="Filter by ability"
        >
          <option value="">All</option>
          {ABILITY_FILTER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-2">
        <label className="text-sm font-medium text-text-secondary">Base Skill:</label>
        <select
          value={baseSkillFilter}
          onChange={(e) => setBaseSkillFilter(e.target.value)}
          className="rounded-lg border border-border-light bg-surface px-3 py-1.5 text-sm text-text-primary focus:ring-2 focus:ring-primary-outline-border focus:outline-none dark:border-border dark:bg-surface-alt"
          aria-label="Filter by base skill"
        >
          <option value="">All</option>
          {baseSkillOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const error = fetchError?.message ?? null;

  return (
    <>
      {error && isOpen && (
        <Alert variant="danger" className="fixed top-4 left-1/2 z-toast max-w-md -translate-x-1/2">
          {error}
        </Alert>
      )}
      <UnifiedSelectionModal
        isOpen={isOpen}
        onClose={onClose}
        title="Add Sub-Skills"
        description="Base skill is added automatically; choose a base for “Any base” skills before confirming."
        items={items}
        isLoading={loading}
        onConfirm={handleConfirm}
        columns={ADD_SUB_SKILL_HEADER_COLUMNS.map((col) => ({
          key: col.key,
          label: col.label,
          sortable: true,
        }))}
        gridColumns="1.4fr 0.8fr 0.7fr"
        itemLabel="sub-skill"
        emptyMessage={error ?? 'No sub-skills available to add'}
        emptySubMessage="Create sub-skills in the Codex or adjust filters."
        searchPlaceholder="Search sub-skills by name, description, or base skill..."
        searchFields={['name', 'description']}
        filterContent={filterContent}
        showFilters={true}
        optionsActiveCount={(abilityFilter ? 1 : 0) + (baseSkillFilter ? 1 : 0)}
        optionsSummary={
          [abilityFilter && `Ability: ${abilityFilter}`, baseSkillFilter && 'Base skill filtered']
            .filter(Boolean)
            .join(' · ') || undefined
        }
        footerExtra={footerExtra}
        confirmDisabled={confirmDisabled}
        size="xl"
        className="md:max-h-[85vh]"
      />
    </>
  );
}
