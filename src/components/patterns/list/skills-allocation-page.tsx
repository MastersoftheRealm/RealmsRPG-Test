/**
 * Skills Allocation Page
 * =======================
 * Shared component for skill point allocation in character creator and creature creator.
 *
 * Features:
 * - Species skills (permanent, can't remove, tag "(species)", greyed remove)
 * - Add Skill / Add Sub-Skill modals
 * - Skill value allocation with proper point costs
 * - Defense allocation (2 pts per +1, max = level)
 * - Point counter
 * - Styling consistent with character sheet skills section
 */

'use client';

import { useState, useMemo, useCallback } from 'react';
import { cn } from '@/lib/utils';
import { Plus } from 'lucide-react';
import { useCodexSkills, type Skill } from '@/hooks';
import {
  calculateSkillBonusWithProficiency,
  calculateSubSkillBonusWithProficiency,
  getLinkedAbilityKeys,
  getHighestLinkedAbilityKey,
  subSkillAllocationAbility,
} from '@/lib/game/formulas';
import { codexSpecificBaseSkillId, isCodexSubSkill } from '@/lib/game/codex-base-skill';
import {
  getTotalSkillPoints,
  skillAllocationIncreaseCost,
  applySkillAllocationIncrease,
  applySkillAllocationDecrease,
  calculateSimpleSkillPointsSpent,
  resolveSkillAllocationRules,
  isSkillAllocationProficient,
  skillAllocationShownValue,
} from '@/lib/game/skill-allocation';
import {
  applyAddedBaseSkills,
  applyAddedSubSkills,
  buildCharacterSkillsForSubModal,
  buildExistingSkillIdSet,
  buildExistingSkillNames,
  removeAllocatedSkill,
} from '@/lib/game/skill-allocation-add';
import { useGameRules } from '@/hooks';
import { SkillRow } from './skill-row';
import { PointStatus } from '../chrome/point-status';
import { AddSkillModal } from '../select/add-skill-modal';
import { AddSubSkillModal } from '../select/add-sub-skill-modal';
import {
  DefenseStatTile,
  ABILITY_INFO,
  ABILITY_CONSTRAINTS,
  CREATOR_ALLOCATION_GRID_CLASS,
} from '../stat-tiles';
import { Button, Spinner, Alert, Card, PageHeader, TableScroll } from '@/components/ui';
import { ABILITY_ORDER, type Abilities, type DefenseSkills } from '@/types';
import { CREATURE_SUB_SKILL_HIGHEST_ABILITY_LABEL } from '@/app/(main)/creature-creator/creature-sub-skill-highest-ability-label';

export interface DefenseBonusesCardProps {
  defenseSkills: DefenseSkills;
  onDefenseChange: (defense: DefenseSkills) => void;
  level: number;
  remainingPoints: number;
  abilities: Abilities;
  skillRules: ReturnType<typeof resolveSkillAllocationRules>;
  className?: string | undefined;
  /** Nested under SkillsAllocationPage shell — no outer card or uppercase title. */
  embedded?: boolean | undefined;
}

export function DefenseBonusesCard({
  defenseSkills,
  onDefenseChange,
  level,
  remainingPoints,
  abilities,
  skillRules,
  className,
  embedded = false,
}: DefenseBonusesCardProps) {
  const maxDefenseSkill = ABILITY_CONSTRAINTS.getMaxDefenseSkill(level);

  const handleDefenseChange = useCallback(
    (defenseKey: keyof DefenseSkills, value: number) => {
      onDefenseChange({ ...defenseSkills, [defenseKey]: value });
    },
    [defenseSkills, onDefenseChange],
  );

  const body = (
    <>
      <h3 className={cn('font-bold text-primary-fg', embedded ? 'mb-1 text-base' : 'mb-2 text-lg')}>
        Defense bonuses
      </h3>
      <p className={cn('text-sm text-text-muted', embedded ? 'mb-3' : 'mb-4')}>
        Spend {skillRules.defenseIncreaseCost} skill points to increase a defense bonus by 1 (max
        bonus equals your level).
      </p>
      <div className={CREATOR_ALLOCATION_GRID_CLASS}>
        {ABILITY_ORDER.map((ability) => {
          const defenseKey = ABILITY_INFO[ability].defenseKey;
          return (
            <DefenseStatTile
              key={defenseKey}
              ability={ability}
              abilities={abilities}
              defenseSkills={defenseSkills}
              level={level}
              showSpendControls
              showTempControls={false}
              maxDefenseSkill={maxDefenseSkill}
              skillPointsRemaining={remainingPoints}
              enforceSkillPointBudget
              defenseIncreaseCost={skillRules.defenseIncreaseCost}
              onDefenseChange={handleDefenseChange}
              layout="creator"
            />
          );
        })}
      </div>
    </>
  );

  if (embedded) {
    return <div className={cn('mt-2 border-t border-border-light pt-4', className)}>{body}</div>;
  }

  return <Card className={cn('p-4 shadow-md', className)}>{body}</Card>;
}

export interface SkillsAllocationPageProps {
  /** Character or creature */
  entityType: 'character' | 'creature';
  level: number;
  abilities: Abilities;
  /** Current skill allocations: skillId -> value */
  allocations: Record<string, number>;
  /** Defense bonuses from skill points */
  defenseSkills: DefenseSkills;
  /** Species skill IDs (always proficient, can't remove). Id "0" = "Any" (extra skill point only). */
  speciesSkillIds: Set<string>;
  /** Path-recommended skill IDs (auto-added as proficient, show sourceLabel, can remove). */
  pathSkillIds?: Set<string> | undefined;
  /** Label for path skills (e.g. archetype name), shown as "(label)" like species. */
  pathSourceLabel?: string | undefined;
  /** Extra skill points (e.g. when species has skill id "0" = Any) */
  extraSkillPoints?: number | undefined;
  /** Callback when allocations change */
  onAllocationsChange: (allocations: Record<string, number>) => void;
  /** Callback when defense skills change */
  onDefenseChange: (defense: DefenseSkills) => void;
  /** Optional: chosen ability per skill (for multi-ability skills). Key = skill ID (base skill for sub-skills). */
  skillAbilities?: Record<string, string> | undefined;
  /** Optional: callback when user changes chosen ability for a skill */
  onSkillAbilityChange?: ((skillId: string, abilityKey: string) => void) | undefined;
  /** Optional footer (e.g. Back/Continue buttons) */
  footer?: React.ReactNode | undefined;
  /** Optional content rendered after the description (e.g. path help card) */
  afterDescription?: React.ReactNode | undefined;
  /** Optional heading-side content (e.g. help icon). */
  headingAddon?: React.ReactNode | undefined;
  /** Optional help content next to the "Add Sub-Skill" button. */
  addSubSkillAddon?: React.ReactNode | undefined;
  /** When true, hide the Defense Bonuses section (e.g. for choose-a-path creation) */
  hideDefenseBonuses?: boolean | undefined;
  /** When true, hide sub-skills and the Add Sub-Skill control (Layer 1 path mode). */
  hideSubSkills?: boolean | undefined;
  /** When true, omit the page title/description (parent shell owns the step header). */
  embeddedInShell?: boolean | undefined;
  /** When true with embeddedInShell, omit the duplicate compact PointStatus (header badge shows pool). */
  hidePointsTracker?: boolean | undefined;
  /** Optional className */
  className?: string | undefined;
}

export function SkillsAllocationPage({
  entityType,
  level,
  abilities,
  allocations,
  defenseSkills,
  speciesSkillIds,
  pathSkillIds,
  pathSourceLabel,
  extraSkillPoints = 0,
  onAllocationsChange,
  onDefenseChange,
  skillAbilities = {},
  onSkillAbilityChange,
  footer,
  afterDescription,
  headingAddon,
  addSubSkillAddon,
  hideDefenseBonuses = false,
  hideSubSkills = false,
  embeddedInShell = false,
  hidePointsTracker = false,
  className,
}: SkillsAllocationPageProps) {
  const { data: allSkills = [], isLoading } = useCodexSkills();
  const { rules } = useGameRules();
  const skillRules = resolveSkillAllocationRules(rules);
  const [addSkillModalOpen, setAddSkillModalOpen] = useState(false);
  const [addSubSkillModalOpen, setAddSubSkillModalOpen] = useState(false);

  const totalPoints = getTotalSkillPoints(level, entityType) + extraSkillPoints;

  const skillMeta = useMemo(() => {
    const map = new Map<string, { isSubSkill: boolean }>();
    allSkills.forEach((s: Skill) => {
      map.set(s.id, { isSubSkill: isCodexSubSkill(s) });
    });
    return map;
  }, [allSkills]);

  const spentPoints = useMemo(
    () =>
      calculateSimpleSkillPointsSpent(
        allocations,
        speciesSkillIds,
        skillMeta,
        defenseSkills,
        skillRules,
      ),
    [allocations, speciesSkillIds, skillMeta, defenseSkills, skillRules],
  );

  const remainingPoints = totalPoints - spentPoints;
  const maxAddSkillSelections = Math.floor(remainingPoints / skillRules.gainProficiencyCost);

  const orderedSkills = useMemo(() => {
    const subsByBase: Record<string, Skill[]> = {};
    const inList = (id: string | number) => {
      const key = String(id);
      return (speciesSkillIds.has(key) && key !== '0') || key in allocations;
    };
    if (!allSkills.length) return [] as Skill[];

    allSkills.forEach((s: Skill) => {
      if (s.base_skill_id !== undefined) {
        const baseKey = String(s.base_skill_id);
        if (!subsByBase[baseKey]) subsByBase[baseKey] = [];
        subsByBase[baseKey].push(s);
      }
    });

    const baseSkills = allSkills.filter((s: Skill) => s.base_skill_id === undefined);
    baseSkills.sort((a: Skill, b: Skill) =>
      String(a.name ?? '').localeCompare(String(b.name ?? '')),
    );
    const result: Skill[] = [];
    baseSkills.forEach((base: Skill) => {
      const baseKey = String(base.id);
      const subs = subsByBase[baseKey] || [];
      const subsInList = subs.filter((sub: Skill) => inList(sub.id));
      const baseInList = inList(base.id);
      if (!baseInList) return;
      result.push(base);
      subsInList.sort((a: Skill, b: Skill) =>
        String(a.name ?? '').localeCompare(String(b.name ?? '')),
      );
      result.push(...subsInList);
    });
    return result;
  }, [allSkills, speciesSkillIds, allocations]);

  const existingSkillIds = useMemo(
    () => buildExistingSkillIdSet(speciesSkillIds, allocations),
    [speciesSkillIds, allocations],
  );

  const existingSkillNames = useMemo(
    () => buildExistingSkillNames(allSkills, existingSkillIds),
    [allSkills, existingSkillIds],
  );

  const characterSkillsForSubModal = useMemo(
    () => buildCharacterSkillsForSubModal(allSkills, existingSkillIds, allocations),
    [allSkills, existingSkillIds, allocations],
  );

  const handleRemoveSkill = useCallback(
    (skillId: string) => {
      if (speciesSkillIds.has(skillId)) return;
      onAllocationsChange(removeAllocatedSkill(allocations, skillId, allSkills));
    },
    [allocations, allSkills, speciesSkillIds, onAllocationsChange],
  );

  const handleAllocate = useCallback(
    (skillId: string, delta: number) => {
      const skill = allSkills.find((s: Skill) => String(s.id) === skillId);
      if (!skill) return;

      const current = allocations[skillId];
      const isSubSkill = isCodexSubSkill(skill);
      const isSpecies = speciesSkillIds.has(skillId);

      if (delta > 0) {
        if (isSubSkill) {
          const parentId = codexSpecificBaseSkillId(skill.base_skill_id);
          const parent = parentId
            ? allSkills.find((s: Skill) => String(s.id) === parentId)
            : undefined;
          const parentProficient = Boolean(
            parent &&
            isSkillAllocationProficient(
              allocations[String(parent.id)],
              false,
              speciesSkillIds.has(String(parent.id)),
            ),
          );
          if (!parentProficient) return;
        }
        const cost = skillAllocationIncreaseCost(current, isSubSkill, isSpecies, skillRules);
        if (remainingPoints < cost) return;
        onAllocationsChange(
          applySkillAllocationIncrease(allocations, skillId, isSubSkill, isSpecies),
        );
        return;
      }

      onAllocationsChange(
        applySkillAllocationDecrease(allocations, skillId, {
          isSubSkill,
          isSpecies,
          codexSkills: allSkills,
          speciesSkillIds,
        }),
      );
    },
    [allocations, allSkills, speciesSkillIds, remainingPoints, onAllocationsChange, skillRules],
  );

  const handleAddSkills = useCallback(
    (skills: Skill[]) => {
      onAllocationsChange(applyAddedBaseSkills(allocations, skills));
      setAddSkillModalOpen(false);
    },
    [allocations, onAllocationsChange],
  );

  const handleAddSubSkills = useCallback(
    (
      skills: Array<
        Skill & { selectedBaseSkillId?: string | undefined; autoAddBaseSkill?: Skill | undefined }
      >,
    ) => {
      onAllocationsChange(applyAddedSubSkills(allocations, skills));
      setAddSubSkillModalOpen(false);
    },
    [allocations, onAllocationsChange],
  );

  const getSkillBonus = useCallback(
    (skill: Skill, value: number, isProficient: boolean, chosenAbilityKey?: string) => {
      return calculateSkillBonusWithProficiency(
        skill.ability,
        value,
        abilities,
        isProficient,
        chosenAbilityKey,
      );
    },
    [abilities],
  );

  const getSubSkillBonus = useCallback(
    (
      skill: Skill,
      subValue: number,
      baseValue: number,
      baseProficient: boolean,
      isProficient: boolean,
      chosenAbilityKey?: string,
    ) => {
      return calculateSubSkillBonusWithProficiency(
        skill.ability,
        subValue,
        baseValue,
        baseProficient,
        abilities,
        isProficient,
        chosenAbilityKey,
      );
    },
    [abilities],
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner size="md" />
      </div>
    );
  }

  const visibleSkills = hideSubSkills
    ? orderedSkills.filter((skill) => skill.base_skill_id === undefined)
    : orderedSkills;

  return (
    <div className={cn(embeddedInShell ? 'min-w-0' : 'mx-auto max-w-5xl', className)}>
      {embeddedInShell ? (
        hidePointsTracker ? null : (
          <div className="mb-4 flex justify-end">
            <PointStatus total={totalPoints} spent={spentPoints} variant="compact" />
          </div>
        )
      ) : (
        <PageHeader
          title={
            <span className="inline-flex items-center gap-1">
              Allocate Skills
              {headingAddon}
            </span>
          }
          size="sm"
          className="mb-6"
          actions={<PointStatus total={totalPoints} spent={spentPoints} variant="compact" />}
          description={
            <>
              Spend Skill points to gain proficiency, increase Skill values, or boost defenses.
              Species Skills are always proficient and cannot be removed.
              {speciesSkillIds.has('0') && ' Species option "Any" gives one extra Skill point.'}
              {afterDescription != null && <div className="mt-4">{afterDescription}</div>}
            </>
          }
        />
      )}

      {embeddedInShell ? (
        <p className="mb-4 text-sm text-text-muted">
          Spend skill points on proficiencies, skill values, and defense bonuses. Species skills
          stay proficient and cannot be removed.
          {speciesSkillIds.has('0') && ' Species option "Any" grants one extra skill point.'}
          {afterDescription != null && <span className="mt-2 block">{afterDescription}</span>}
        </p>
      ) : null}

      {/* Add Skill / Add Sub-Skill — always openable to browse; budget warning lives in the modal */}
      <div className={cn('flex flex-wrap gap-3', embeddedInShell ? 'mb-4' : 'mb-6')}>
        <Button size="sm" onClick={() => setAddSkillModalOpen(true)}>
          <Plus size={14} />
          Add Skill
        </Button>
        {!hideSubSkills && (
          <span className="inline-flex items-center gap-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAddSubSkillModalOpen(true)}
              disabled={remainingPoints < 1}
              title={remainingPoints < 1 ? 'No Skill points remaining' : undefined}
            >
              <Plus size={14} />
              Add Sub-Skill
            </Button>
            {addSubSkillAddon ? (
              <span className="pointer-events-auto inline-flex shrink-0 items-center">
                {addSubSkillAddon}
              </span>
            ) : null}
          </span>
        )}
      </div>

      {/* Single flat Skills table — same layout as character sheet (Prof, Skill, Ability, Bonus, Value) */}
      <Card
        className={cn(
          'overflow-hidden p-0',
          embeddedInShell ? 'mb-6 border border-border-light shadow-sm' : 'mb-8 shadow-md',
        )}
      >
        <TableScroll>
          <table className="w-full min-w-[32rem] text-sm">
            <thead>
              <tr className="border-b-2 border-border-light text-xs tracking-wider text-text-muted uppercase">
                <th className="w-10 min-w-10 py-2 pl-3 text-center">Prof</th>
                <th className="py-2 pl-2 text-left">Skill</th>
                <th className="min-w-16 px-1 py-2 text-center whitespace-nowrap">Ability</th>
                <th className="w-28 min-w-[7rem] py-2 text-center whitespace-nowrap">Bonus</th>
                <th className="w-10 min-w-10 py-2">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleSkills.map((skill) => {
                const isSubSkill = isCodexSubSkill(skill);
                const parentId = codexSpecificBaseSkillId(skill.base_skill_id);
                const baseSkill =
                  isSubSkill && parentId
                    ? allSkills.find((s: Skill) => String(s.id) === parentId)
                    : null;
                const baseRaw = baseSkill ? allocations[String(baseSkill.id)] : undefined;
                const baseValue = skillAllocationShownValue(baseRaw);
                const baseProficient = Boolean(
                  baseSkill &&
                  isSkillAllocationProficient(
                    baseRaw,
                    false,
                    speciesSkillIds.has(String(baseSkill.id)),
                  ),
                );
                const rawValue = allocations[String(skill.id)];
                const isSpeciesSkill = speciesSkillIds.has(String(skill.id));
                const isPathSkill =
                  !isSpeciesSkill && (pathSkillIds?.has(String(skill.id)) ?? false);
                const effectiveValue = skillAllocationShownValue(rawValue);
                const proficient = isSkillAllocationProficient(
                  rawValue,
                  isSubSkill,
                  isSpeciesSkill,
                );
                const subAbility = isSubSkill ? subSkillAllocationAbility(skill.ability) : null;
                const linkedKeys = isSubSkill
                  ? (subAbility?.keys ?? [])
                  : getLinkedAbilityKeys(skill.ability);
                const chosenAbilityKey = isSubSkill
                  ? subAbility?.bonusAbilityKey
                  : (skillAbilities[String(skill.id)] ??
                    getHighestLinkedAbilityKey(skill.ability, abilities) ??
                    linkedKeys[0]);
                const bonus = isSubSkill
                  ? getSubSkillBonus(
                      skill,
                      effectiveValue,
                      baseValue,
                      baseProficient,
                      proficient,
                      chosenAbilityKey,
                    )
                  : getSkillBonus(skill, effectiveValue, proficient, chosenAbilityKey);
                const canInc =
                  (!isSubSkill || baseProficient) &&
                  remainingPoints >=
                    skillAllocationIncreaseCost(rawValue, isSubSkill, isSpeciesSkill, skillRules);
                const hasMultipleAbilities = !isSubSkill && linkedKeys.length > 1;
                const showCreatureHighestAbilityHint =
                  entityType === 'creature' && isSubSkill && linkedKeys.length > 1;
                return (
                  <SkillRow
                    key={String(skill.id)}
                    id={String(skill.id)}
                    name={skill.name ?? ''}
                    isSubSkill={isSubSkill}
                    baseSkillName={baseSkill?.name}
                    proficient={proficient}
                    canToggleProficiency={false}
                    value={effectiveValue}
                    bonus={bonus}
                    ability={chosenAbilityKey}
                    showAbilitySet={isSubSkill}
                    availableAbilities={
                      isSubSkill
                        ? linkedKeys.map(String)
                        : hasMultipleAbilities
                          ? linkedKeys.map(String)
                          : undefined
                    }
                    onAbilityChange={
                      hasMultipleAbilities && onSkillAbilityChange
                        ? (key) => onSkillAbilityChange(String(skill.id), key)
                        : undefined
                    }
                    isEditing={true}
                    onValueChange={(d) => handleAllocate(String(skill.id), d)}
                    minValue={isSpeciesSkill ? 0 : 0}
                    canIncrease={canInc}
                    isSpeciesSkill={isSpeciesSkill}
                    sourceLabel={isPathSkill ? pathSourceLabel : undefined}
                    onRemove={
                      isSpeciesSkill ? undefined : () => handleRemoveSkill(String(skill.id))
                    }
                    multiAbilitySubSkillHint={
                      showCreatureHighestAbilityHint
                        ? CREATURE_SUB_SKILL_HIGHEST_ABILITY_LABEL
                        : undefined
                    }
                  />
                );
              })}
            </tbody>
          </table>
        </TableScroll>
        {visibleSkills.length === 0 && (
          <div className="py-8 text-center text-text-muted">
            No Skills added yet. Use &quot;Add Skill&quot; or &quot;Add Sub-Skill&quot; (need at
            least 1 Skill point).
          </div>
        )}
      </Card>

      {!hideDefenseBonuses && (
        <DefenseBonusesCard
          embedded={embeddedInShell}
          className={embeddedInShell ? undefined : 'mb-8'}
          defenseSkills={defenseSkills}
          onDefenseChange={onDefenseChange}
          level={level}
          remainingPoints={remainingPoints}
          abilities={abilities}
          skillRules={skillRules}
        />
      )}

      {allSkills.length === 0 && (
        <Alert variant="warning" className="mb-8">
          No Skill data available. Please check Codex connection.
        </Alert>
      )}

      {footer && <div className="mt-6 border-t border-border-light pt-4">{footer}</div>}

      {addSkillModalOpen ? (
        <AddSkillModal
          isOpen
          onClose={() => setAddSkillModalOpen(false)}
          existingSkillNames={existingSkillNames}
          onAdd={handleAddSkills}
          maxSelections={maxAddSkillSelections}
        />
      ) : null}

      {addSubSkillModalOpen ? (
        <AddSubSkillModal
          isOpen
          onClose={() => setAddSubSkillModalOpen(false)}
          characterSkills={characterSkillsForSubModal}
          existingSkillNames={existingSkillNames}
          onAdd={handleAddSubSkills}
        />
      ) : null}
    </div>
  );
}
