/**
 * GuidedSkillsPanel — Layer 1 skill allocation for the guided creator.
 * Simplified rows: name + ability + source chip, bonus ± with formula tip, X remove.
 * Expand a row for the Codex description and the same additional descriptions the add list shows.
 * Layer 2 browse lives in the parent step (below recommended skills), not on this list.
 */

'use client';

import { useMemo, useCallback, useId, useState } from 'react';
import { X, ChevronDown } from 'lucide-react';
import { cn, formatBonus } from '@/lib/utils';
import { useCodexSkills, useGameRules, type Skill } from '@/hooks';
import {
  calculateSkillBonusWithProficiency,
  calculateSubSkillBonusWithProficiency,
  getHighestLinkedAbilityKey,
  getLinkedAbilityKeys,
} from '@/lib/game/formulas';
import { codexSpecificBaseSkillId, isCodexSubSkill } from '@/lib/game/codex-base-skill';
import {
  getSkillValueIncreaseCost,
  resolveSkillAllocationRules,
} from '@/lib/game/skill-allocation';
import { formatAbilityLabel } from '@/lib/constants/ability-effect-blurbs';
import { ABILITY_FILTER_OPTIONS } from '@/lib/constants/skills';
import {
  DecrementButton,
  DefenseBonusesCard,
  IncrementButton,
  InfoTippy,
  PointStatus,
} from '@/components/patterns';
import { FilterNativeSelect } from '@/components/patterns/filters';
import { DescriptorChip, IconButton, Spinner } from '@/components/ui';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { getSkillExtraDescriptionDetailSections } from '@/lib/skill-extra-descriptions';
import { getGuidedSkillBonusHelp } from '../../../public/tooltip-text';
import type { Abilities, AbilityName, DefenseSkills } from '@/types';

const panelCopy = GUIDED_CREATOR_COPY.steps.skills;

interface GuidedSkillsPanelProps {
  abilities: Abilities;
  allocations: Record<string, number>;
  speciesSkillIds: Set<string>;
  pathSkillIds: Set<string>;
  pathSourceLabel?: string | undefined;
  totalPoints: number;
  spentPoints: number;
  onAllocationsChange: (allocations: Record<string, number>) => void;
  defenseSkills: DefenseSkills;
  onDefenseChange: (defense: DefenseSkills) => void;
  skillAbilities?: Record<string, string> | undefined;
  onSkillAbilityChange?: ((skillId: string, abilityKey: string) => void) | undefined;
  level?: number | undefined;
  className?: string | undefined;
}

interface GuidedSkillRowItem {
  skill: Skill;
  value: number;
  bonus: number;
  abilityLabel: string | null;
  abilityValue: number;
  multiAbility: boolean;
  chosenAbilityKey?: string | undefined;
  linkedAbilityKeys: string[];
  abilitySkillId: string;
  isSpecies: boolean;
  isPath: boolean;
  isSubSkill: boolean;
  baseSkillName?: string | undefined;
  canIncrease: boolean;
  canDecrease: boolean;
}

/** Same Codex text the add-skill row shows: description, then additional descriptions. */
export function AssignedSkillDetails({ skill }: { skill: Skill }) {
  const description = skill.description?.trim() ?? '';
  const sections = getSkillExtraDescriptionDetailSections(skill);
  if (!description && sections.length === 0) return null;

  return (
    <div className="min-w-0 pr-2 pb-2.5 break-words">
      {description ? (
        <p className="font-nunito text-sm leading-relaxed whitespace-pre-wrap text-text-secondary">
          {description}
        </p>
      ) : null}
      {sections.map((section) => (
        <div key={section.label} className={description ? 'mt-3' : undefined}>
          <h3 className="m-0 text-xs font-semibold tracking-wider text-text-muted uppercase">
            {section.label}
          </h3>
          <dl className="m-0 mt-1 space-y-2">
            {section.chips.map((chip) => (
              <div key={chip.name} className="min-w-0">
                <dt className="font-nunito text-sm font-semibold text-text-primary">{chip.name}</dt>
                {chip.description ? (
                  <dd className="m-0 font-nunito text-sm leading-relaxed whitespace-pre-wrap text-text-secondary">
                    {chip.description}
                  </dd>
                ) : null}
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

function assignedSkillHasInfo(skill: Skill): boolean {
  return (
    Boolean(skill.description?.trim()) || getSkillExtraDescriptionDetailSections(skill).length > 0
  );
}

function GuidedSkillRow({
  item,
  pathSourceLabel,
  onDecrease,
  onIncrease,
  onRemove,
  onAbilityChange,
}: {
  item: GuidedSkillRowItem;
  pathSourceLabel?: string | undefined;
  onDecrease: () => void;
  onIncrease: () => void;
  onRemove?: (() => void) | undefined;
  onAbilityChange?: ((skillId: string, abilityKey: string) => void) | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const abilitySelectId = useId();
  const {
    skill,
    value,
    bonus,
    abilityLabel,
    abilityValue,
    multiAbility,
    chosenAbilityKey,
    linkedAbilityKeys,
    abilitySkillId,
    isSpecies,
    isPath,
    isSubSkill,
    baseSkillName,
    canIncrease,
    canDecrease,
  } = item;
  const bonusTone =
    bonus > 0 ? 'text-success-fg' : bonus < 0 ? 'text-danger-fg' : 'text-text-secondary';

  const hasInfo = assignedSkillHasInfo(skill);
  const detailsId = useId();
  const skillName = skill.name ?? 'skill';
  const bonusHelp = abilityLabel
    ? getGuidedSkillBonusHelp({
        abilityLabel,
        abilityValue,
        skillValue: value,
        skillBonus: bonus,
        multiAbility,
      })
    : null;

  return (
    <li className="border-b border-border-light last:border-b-0">
      {/* DESIGN_INTENT: Name, chevron, and desc chips share one horizontal band (chips to the
          right of the name); wrap only when width forces it. Controls stay shrink-0. */}
      <div className="flex items-start gap-2 py-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <button
              type="button"
              onClick={() => hasInfo && setExpanded(!expanded)}
              disabled={!hasInfo}
              className={cn(
                'inline-flex min-h-11 max-w-full shrink-0 items-center gap-1.5 py-0 text-left',
                hasInfo ? 'cursor-pointer' : 'cursor-default',
              )}
              aria-expanded={hasInfo ? expanded : undefined}
              aria-controls={hasInfo && expanded ? detailsId : undefined}
              aria-label={
                hasInfo ? `${expanded ? 'Collapse' : 'Expand'} ${skillName} details` : undefined
              }
            >
              <span className="font-nunito font-semibold text-text-primary">
                {item.isSubSkill ? <span className="pl-1 text-text-secondary">↳ </span> : null}
                {skill.name}
              </span>
              {hasInfo && (
                <ChevronDown
                  className={cn(
                    'h-4 w-4 shrink-0 text-text-muted transition-transform',
                    expanded && 'rotate-180',
                  )}
                  aria-hidden
                />
              )}
            </button>
            {/* DESIGN_INTENT: Ability = primary (guided ability chips); Species = descriptor; path = primary source */}
            {multiAbility && onAbilityChange && linkedAbilityKeys.length > 1 ? (
              <FilterNativeSelect
                id={abilitySelectId}
                value={chosenAbilityKey ?? linkedAbilityKeys[0]}
                onChange={(e) => onAbilityChange(abilitySkillId, e.target.value)}
                aria-label={panelCopy.abilityPickerLabel(skillName)}
                wrapperClassName="w-auto"
                className="h-11 min-h-11 w-auto min-w-[7.5rem] px-2 pr-9 text-xs md:h-8 md:min-h-8"
              >
                {linkedAbilityKeys.map((key) => {
                  const opt = ABILITY_FILTER_OPTIONS.find((o) => o.value === key);
                  return (
                    <option key={key} value={key}>
                      {opt?.label ?? formatAbilityLabel(key as AbilityName)}
                    </option>
                  );
                })}
              </FilterNativeSelect>
            ) : (
              abilityLabel && (
                <DescriptorChip
                  variant="primary"
                  size="sm"
                  title={`Contributing Ability: ${abilityLabel}`}
                >
                  {abilityLabel}
                </DescriptorChip>
              )
            )}
            {isSubSkill && baseSkillName && (
              <DescriptorChip variant="descriptor" size="sm" title={baseSkillName}>
                {baseSkillName}
              </DescriptorChip>
            )}
            {isSpecies && (
              <DescriptorChip variant="descriptor" size="sm">
                Species
              </DescriptorChip>
            )}
            {isPath && pathSourceLabel && (
              <DescriptorChip variant="primary" size="sm" title={pathSourceLabel}>
                {pathSourceLabel}
              </DescriptorChip>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <DecrementButton
            onClick={onDecrease}
            disabled={!canDecrease}
            size="sm"
            title={`Decrease ${skillName} Skill Value`}
          />
          {/* DESIGN_INTENT: Skill Bonus tip uses InfoTippy + getGuidedSkillBonusHelp (parameterized
              like getAbilityPointsHelp) — supplementary formula copy with live numbers, not a required control. */}
          {bonusHelp ? (
            <InfoTippy
              content={bonusHelp}
              label={`How ${skillName} Skill Bonus is calculated`}
              placement="top"
            >
              <button
                type="button"
                aria-label={`${formatBonus(bonus)}, how ${skillName} Skill Bonus is calculated`}
                className={cn(
                  'min-h-11 min-w-[2.5rem] rounded-md px-0.5 text-center font-display text-base font-bold tabular-nums sm:min-w-[2.75rem] sm:text-lg',
                  'hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-primary-outline-border focus-visible:ring-offset-2 focus-visible:outline-none',
                  bonusTone,
                )}
              >
                {formatBonus(bonus)}
              </button>
            </InfoTippy>
          ) : (
            <span
              className={cn(
                'min-w-[2.5rem] text-center font-display text-base font-bold tabular-nums sm:min-w-[2.75rem] sm:text-lg',
                bonusTone,
              )}
            >
              {formatBonus(bonus)}
            </span>
          )}
          <IncrementButton
            onClick={onIncrease}
            disabled={!canIncrease}
            size="sm"
            title={`Increase ${skillName} Skill Value`}
          />
          {onRemove ? (
            <IconButton
              variant="ghost"
              size="sm"
              onClick={onRemove}
              label={`Remove ${skillName}`}
              className="min-h-11 min-w-11 shrink-0 text-danger-fg hover:bg-danger-light"
            >
              <X className="h-4 w-4" aria-hidden />
            </IconButton>
          ) : (
            <span className="w-11 shrink-0" aria-hidden />
          )}
        </div>
      </div>

      {expanded && hasInfo ? (
        <div id={detailsId}>
          <AssignedSkillDetails skill={skill} />
        </div>
      ) : null}
    </li>
  );
}

export function GuidedSkillsPanel({
  abilities,
  allocations,
  speciesSkillIds,
  pathSkillIds,
  pathSourceLabel,
  totalPoints,
  spentPoints,
  onAllocationsChange,
  defenseSkills,
  onDefenseChange,
  skillAbilities = {},
  onSkillAbilityChange,
  level = 1,
  className,
}: GuidedSkillsPanelProps) {
  const { data: allSkills = [], isLoading } = useCodexSkills();
  const { rules } = useGameRules();
  const skillRules = resolveSkillAllocationRules(rules);

  const remainingPoints = totalPoints - spentPoints;

  const visibleSkillIds = useMemo(() => {
    const ids = new Set<string>();
    speciesSkillIds.forEach((id) => {
      if (id !== '0') ids.add(id);
    });
    Object.keys(allocations).forEach((id) => ids.add(id));
    return ids;
  }, [speciesSkillIds, allocations]);

  const orderedSkills = useMemo(() => {
    const subsByBase: Record<string, Skill[]> = {};
    const inList = (id: string | number) => visibleSkillIds.has(String(id));

    allSkills.forEach((s) => {
      if (s.base_skill_id !== undefined) {
        const baseKey = String(s.base_skill_id);
        if (!subsByBase[baseKey]) subsByBase[baseKey] = [];
        subsByBase[baseKey].push(s);
      }
    });

    const baseSkills = allSkills.filter((s) => s.base_skill_id === undefined);
    const rank = (id: string) => {
      if (speciesSkillIds.has(id)) return 0;
      if (pathSkillIds.has(id)) return 1;
      return 2;
    };
    baseSkills.sort((a, b) => {
      const ra = rank(String(a.id));
      const rb = rank(String(b.id));
      if (ra !== rb) return ra - rb;
      return String(a.name ?? '').localeCompare(String(b.name ?? ''));
    });

    const result: Skill[] = [];
    baseSkills.forEach((base) => {
      const baseKey = String(base.id);
      const subs = subsByBase[baseKey] ?? [];
      const subsInList = subs.filter((sub) => inList(sub.id));
      const baseInList = inList(base.id);
      if (!baseInList && subsInList.length === 0) return;
      if (baseInList) result.push(base);
      subsInList.sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')));
      result.push(...subsInList);
    });
    return result;
  }, [allSkills, visibleSkillIds, speciesSkillIds, pathSkillIds]);

  const handleRemove = useCallback(
    (skillId: string) => {
      if (speciesSkillIds.has(skillId)) return;
      const rest = { ...allocations };
      delete rest[skillId];
      onAllocationsChange(rest);
    },
    [allocations, speciesSkillIds, onAllocationsChange],
  );

  const handleAllocate = useCallback(
    (skillId: string, delta: number) => {
      const skill = allSkills.find((s) => String(s.id) === skillId);
      if (!skill) return;

      const current = allocations[skillId] ?? 0;
      const isSubSkill = isCodexSubSkill(skill);

      if (delta > 0) {
        const cost = getSkillValueIncreaseCost(current, isSubSkill, skillRules);
        if (remainingPoints < cost) return;
        onAllocationsChange({ ...allocations, [skillId]: current + 1 });
      } else if (current > 0) {
        const newVal = current - 1;
        if (isSubSkill && newVal === 0) {
          handleRemove(skillId);
        } else {
          onAllocationsChange({ ...allocations, [skillId]: newVal });
        }
      }
    },
    [allocations, allSkills, remainingPoints, onAllocationsChange, skillRules, handleRemove],
  );

  const rowItems = useMemo((): GuidedSkillRowItem[] => {
    return orderedSkills.map((skill) => {
      const skillId = String(skill.id);
      const isSubSkill = isCodexSubSkill(skill);
      const parentId = codexSpecificBaseSkillId(skill.base_skill_id);
      const baseSkill =
        isSubSkill && parentId ? allSkills.find((s) => String(s.id) === parentId) : null;
      const baseValue = baseSkill ? (allocations[String(baseSkill.id)] ?? 0) : 0;
      const baseProficient = Boolean(
        baseSkill &&
        (speciesSkillIds.has(String(baseSkill.id)) ||
          (allocations[String(baseSkill.id)] ?? -1) >= 0),
      );
      const value = Math.max(0, allocations[skillId] ?? 0);
      const isSpecies = speciesSkillIds.has(skillId);
      const isPath = !isSpecies && pathSkillIds.has(skillId);
      const skillForAbility = baseSkill ?? skill;
      const linkedKeys = getLinkedAbilityKeys(skillForAbility.ability);
      const abilitySkillId = String(skillForAbility.id);
      const chosenAbilityKey =
        skillAbilities[abilitySkillId] ??
        getHighestLinkedAbilityKey(skillForAbility.ability, abilities) ??
        linkedKeys[0];
      const abilityValue = chosenAbilityKey ? (abilities[chosenAbilityKey as AbilityName] ?? 0) : 0;
      const abilityLabel = chosenAbilityKey
        ? formatAbilityLabel(chosenAbilityKey as AbilityName)
        : null;
      const proficient = isSubSkill ? value >= 1 : value >= 0;
      const bonus = isSubSkill
        ? calculateSubSkillBonusWithProficiency(
            skill.ability,
            value,
            baseValue,
            baseProficient,
            abilities,
            proficient,
            chosenAbilityKey,
          )
        : calculateSkillBonusWithProficiency(
            skill.ability,
            value,
            abilities,
            true,
            chosenAbilityKey,
          );
      const canInc = isSubSkill
        ? baseProficient &&
          remainingPoints >=
            (value === 0
              ? skillRules.gainProficiencyCost
              : getSkillValueIncreaseCost(value, true, skillRules))
        : remainingPoints >=
          (value === 0
            ? skillRules.gainProficiencyCost
            : getSkillValueIncreaseCost(value, false, skillRules));

      return {
        skill,
        value,
        bonus,
        abilityLabel,
        abilityValue,
        multiAbility: linkedKeys.length > 1,
        chosenAbilityKey,
        linkedAbilityKeys: linkedKeys as string[],
        abilitySkillId,
        isSpecies,
        isPath,
        isSubSkill,
        baseSkillName: isSubSkill ? baseSkill?.name : undefined,
        canIncrease: canInc,
        canDecrease: value > 0,
      };
    });
  }, [
    orderedSkills,
    allSkills,
    allocations,
    speciesSkillIds,
    pathSkillIds,
    abilities,
    remainingPoints,
    skillRules,
    skillAbilities,
  ]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner size="md" />
      </div>
    );
  }

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex justify-center">
        <PointStatus
          total={totalPoints}
          spent={spentPoints}
          label="Skill Points"
          variant="inline"
        />
      </div>

      <div className="rounded-card border border-border-light bg-surface shadow-sm">
        {rowItems.length === 0 ? (
          <p className="px-4 py-8 text-center font-nunito text-sm text-text-secondary">
            {panelCopy.emptySkills}
          </p>
        ) : (
          <ul className="px-3 sm:px-4">
            {rowItems.map((item) => {
              const skillId = String(item.skill.id);
              return (
                <GuidedSkillRow
                  key={skillId}
                  item={item}
                  pathSourceLabel={pathSourceLabel}
                  onDecrease={() => handleAllocate(skillId, -1)}
                  onIncrease={() => handleAllocate(skillId, 1)}
                  onRemove={item.isSpecies ? undefined : () => handleRemove(skillId)}
                  onAbilityChange={onSkillAbilityChange}
                />
              );
            })}
          </ul>
        )}
      </div>

      <DefenseBonusesCard
        defenseSkills={defenseSkills}
        onDefenseChange={onDefenseChange}
        level={level}
        remainingPoints={remainingPoints}
        abilities={abilities}
        skillRules={skillRules}
      />
    </div>
  );
}
