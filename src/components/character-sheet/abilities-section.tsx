/**
 * Abilities Section
 * =================
 * Displays the six core abilities in a row with clickable roll buttons,
 * followed by a separate defenses row with defense scores and roll buttons.
 *
 * // DESIGN_INTENT: Dense like sheet-header LargeStatBlock — label glued to value.
 * C3 equal-track 2/3/6 grid; tiles in a row share height (`h-full`); labels are
 * GAME_RULES full names that wrap inside the tile. Ability play = RollButton;
 * defense glance = Score, play = smaller bonus RollButton.
 * Sheet Edit = rules spend; sheet Temp Modifier = layered deltas (ADR-0006 / TASK-782).
 */

'use client';

import { useMemo, useState } from 'react';
import {
  EditSectionToggle,
  PointStatus,
  TempModifierToggle,
  ABILITY_INFO,
  ABILITY_CONSTRAINTS,
  DefenseStatTile,
  SHEET_ABILITY_MAX,
  sheetAbilityBudgetHint,
  SHEET_STAT_GRID_CLASS,
} from '@/components/patterns';
import { Card } from '@/components/ui';
import { cn } from '@/lib/utils';
import { resolveSkillAllocationRules } from '@/rules/skill-allocation';
import { calculateAbilityScoreCost } from '@/rules/formulas';
import { calculateScoreFromBonus } from '@/rules/calculations';
import { useGameRules } from '@/hooks';
import {
  getDefenseTempModifier,
  getEffectiveAbilities,
  sectionTempModifierTint,
} from '@/lib/character/temp-modifiers';
import {
  ABILITY_ORDER,
  type Abilities,
  type AbilityName,
  type CharacterTempModifiers,
  type DefenseName,
  type DefenseSkills,
} from '@/types';
import { AbilityStatTile } from './ability-stat-tile';
import { SheetAllocationResetButton } from './sheet-allocation-reset-button';

// =============================================================================
// Types
// =============================================================================

interface AbilitiesSectionProps {
  abilities: Abilities;
  defenseSkills?: DefenseSkills | undefined;
  level: number;
  archetypeAbility?: AbilityName | undefined;
  martialAbility?: AbilityName | undefined;
  powerAbility?: AbilityName | undefined;
  isEditMode?: boolean | undefined;
  isTempModifierMode?: boolean | undefined;
  totalAbilityPoints?: number | undefined;
  spentAbilityPoints?: number | undefined;
  totalSkillPoints?: number | undefined;
  spentSkillPoints?: number | undefined;
  tempModifiers?: CharacterTempModifiers | undefined;
  onTempModifiersChange?: ((patch: CharacterTempModifiers) => void) | undefined;
  onAbilityChange?: ((ability: AbilityName, value: number) => void) | undefined;
  onDefenseChange?: ((defense: keyof DefenseSkills, value: number) => void) | undefined;
  onResetAbilityAllocations?: (() => void) | undefined;
}

// =============================================================================
// Main Component
// =============================================================================

export function AbilitiesSection({
  abilities,
  defenseSkills,
  level,
  martialAbility,
  powerAbility,
  isEditMode = false,
  isTempModifierMode = false,
  totalAbilityPoints,
  spentAbilityPoints,
  totalSkillPoints,
  spentSkillPoints,
  tempModifiers,
  onTempModifiersChange,
  onAbilityChange,
  onDefenseChange,
  onResetAbilityAllocations,
}: AbilitiesSectionProps) {
  const [sectionAdjustOpen, setSectionAdjustOpen] = useState(false);
  const sheetModeKey = `${isEditMode}:${isTempModifierMode}`;
  const [prevSheetModeKey, setPrevSheetModeKey] = useState(sheetModeKey);
  if (sheetModeKey !== prevSheetModeKey) {
    setPrevSheetModeKey(sheetModeKey);
    setSectionAdjustOpen(false);
  }

  const showSpendControls = isEditMode && sectionAdjustOpen;
  const showTempControls = isTempModifierMode && sectionAdjustOpen;
  const showEditControls = showSpendControls || showTempControls;
  const showSectionToggle = isEditMode || isTempModifierMode;

  const effectiveAbilities = useMemo(
    () => getEffectiveAbilities(abilities, tempModifiers),
    [abilities, tempModifiers],
  );
  const { rules } = useGameRules();
  const defenseIncreaseCost = resolveSkillAllocationRules(rules).defenseIncreaseCost;

  // Calculate ability points spent (base allocation only — temps are not spend)
  const calculatedSpentAbilityPoints = useMemo(() => {
    return ABILITY_ORDER.reduce(
      (sum, ability) => sum + calculateAbilityScoreCost(abilities[ability] ?? 0),
      0,
    );
  }, [abilities]);

  const getDefenseValue = (defenseKey: keyof DefenseSkills): number => {
    return defenseSkills?.[defenseKey] ?? 0;
  };

  const getDefenseBonus = (ability: AbilityName, useEffective: boolean): number => {
    const abilityValue = (useEffective ? effectiveAbilities : abilities)[ability] ?? 0;
    const defenseKey = ABILITY_INFO[ability].defenseKey;
    const defenseValue = getDefenseValue(defenseKey);
    const defenseTemp = getDefenseTempModifier(tempModifiers, defenseKey as DefenseName);
    return abilityValue + defenseValue + defenseTemp;
  };

  const getDefenseScore = (ability: AbilityName, useEffective: boolean): number => {
    return calculateScoreFromBonus(getDefenseBonus(ability, useEffective));
  };

  const maxAbility = SHEET_ABILITY_MAX;
  const maxDefenseSkill = ABILITY_CONSTRAINTS.getMaxDefenseSkill(level);

  const abilityPointsSpent = spentAbilityPoints ?? calculatedSpentAbilityPoints;
  const defensePointsSpent = ABILITY_ORDER.reduce(
    (sum, ability) => sum + getDefenseValue(ABILITY_INFO[ability].defenseKey),
    0,
  );
  /** Net spent can be 0 with offsetting positives/negatives; reset still clears allocations. */
  const hasNonDefaultAbilityScores = ABILITY_ORDER.some(
    (ability) => (abilities[ability] ?? 0) !== 0,
  );
  const canResetAbilityAllocations =
    Boolean(onResetAbilityAllocations) && (hasNonDefaultAbilityScores || defensePointsSpent > 0);

  const abilityRemaining =
    totalAbilityPoints !== undefined ? totalAbilityPoints - abilityPointsSpent : 0;
  const skillPointsRemaining =
    totalSkillPoints !== undefined ? totalSkillPoints - (spentSkillPoints ?? 0) : 0;

  const abilityEditState =
    totalAbilityPoints !== undefined || totalSkillPoints !== undefined
      ? abilityRemaining < 0 || skillPointsRemaining < 0
        ? 'over-budget'
        : abilityRemaining > 0 || skillPointsRemaining > 0
          ? 'has-points'
          : 'normal'
      : 'normal';
  const tempTint = sectionTempModifierTint(tempModifiers, 'abilities');
  const applyToResourceMaxima = tempModifiers?.applyAbilityToResourceMaxima === true;

  return (
    <Card className="relative mb-4 p-4 shadow-md md:p-6">
      {showSectionToggle && (
        <div className="absolute top-3 right-3">
          {isEditMode ? (
            <EditSectionToggle
              state={abilityEditState}
              isActive={sectionAdjustOpen}
              onClick={() => setSectionAdjustOpen((open) => !open)}
              title={
                sectionAdjustOpen
                  ? 'Close point spending'
                  : abilityEditState === 'has-points'
                    ? 'Edit — spend ability/defense points'
                    : abilityEditState === 'over-budget'
                      ? 'Edit — over budget, remove points'
                      : 'Edit abilities & defenses'
              }
            />
          ) : (
            <TempModifierToggle
              isActive={sectionAdjustOpen}
              tint={tempTint}
              onClick={() => setSectionAdjustOpen((open) => !open)}
              title={
                sectionAdjustOpen
                  ? 'Close Temp Modifier'
                  : tempTint === 'none'
                    ? 'Temp Modifier'
                    : 'Temp Modifier (active adjustments)'
              }
            />
          )}
        </div>
      )}

      {showSpendControls && (
        <div className="mb-4 flex flex-col items-center gap-2 rounded-lg bg-surface-secondary p-3">
          <div className="flex w-full flex-wrap items-center justify-center gap-3">
            <div className="flex flex-wrap justify-center gap-4">
              {totalAbilityPoints !== undefined && (
                <PointStatus
                  label="Ability Points"
                  spent={abilityPointsSpent}
                  total={totalAbilityPoints}
                  variant="inline"
                />
              )}
              {totalSkillPoints !== undefined && (
                <PointStatus
                  label="Skill Points (Defenses)"
                  spent={spentSkillPoints ?? 0}
                  total={totalSkillPoints}
                  variant="inline"
                />
              )}
            </div>
            {onResetAbilityAllocations && (
              <SheetAllocationResetButton
                kind="abilities"
                disabled={!canResetAbilityAllocations}
                onConfirm={onResetAbilityAllocations}
              />
            )}
          </div>
          <div className="text-xs text-text-muted">
            {sheetAbilityBudgetHint(defenseIncreaseCost, maxDefenseSkill)}
          </div>
        </div>
      )}

      {showTempControls && (
        <div className="mb-4 flex flex-col items-center gap-2 rounded-lg bg-surface-secondary p-3">
          <p className="text-center text-xs text-text-secondary">
            Temp Modifier — layered Bonus/Penalty (does not spend points). Values tint gold or
            danger.
          </p>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-text-primary">
            <input
              type="checkbox"
              checked={applyToResourceMaxima}
              onChange={(e) =>
                onTempModifiersChange?.({
                  applyAbilityToResourceMaxima: e.target.checked,
                })
              }
              className="rounded border-border"
              aria-describedby="ability-temp-resource-maxima-help"
            />
            <span>Apply ability temps to max Health / Energy / TP</span>
          </label>
          <p
            id="ability-temp-resource-maxima-help"
            className="text-center text-[10px] text-text-muted"
          >
            Default off. When on, ability Temp Modifiers also adjust resource maxima.
          </p>
        </div>
      )}

      {/* Abilities — label + roll; equal gap + tile padding (not squashed, not empty) */}
      <div className={cn('mb-4', SHEET_STAT_GRID_CLASS)}>
        {ABILITY_ORDER.map((ability) => (
          <AbilityStatTile
            key={ability}
            ability={ability}
            abilities={abilities}
            powerAbility={powerAbility}
            martialAbility={martialAbility}
            tempModifiers={tempModifiers}
            showSpendControls={showSpendControls}
            showTempControls={showTempControls}
            showEditControls={showEditControls}
            maxAbility={maxAbility}
            abilityRemaining={abilityRemaining}
            totalAbilityPoints={totalAbilityPoints}
            onAbilityChange={onAbilityChange}
            onTempModifiersChange={onTempModifiersChange}
          />
        ))}
      </div>

      {/* Defenses — Score glance + roll; same tip/tile rhythm as abilities */}
      <div className="border-t border-border-light pt-4">
        <div className={SHEET_STAT_GRID_CLASS}>
          {ABILITY_ORDER.map((ability) => (
            <DefenseStatTile
              key={ABILITY_INFO[ability].defenseKey}
              ability={ability}
              abilities={abilities}
              defenseSkills={defenseSkills}
              level={level}
              tempModifiers={tempModifiers}
              showSpendControls={showSpendControls}
              showTempControls={showTempControls}
              maxDefenseSkill={maxDefenseSkill}
              skillPointsRemaining={skillPointsRemaining}
              enforceSkillPointBudget={totalSkillPoints !== undefined}
              defenseIncreaseCost={defenseIncreaseCost}
              defenseBonus={getDefenseBonus(ability, true)}
              defenseScore={getDefenseScore(ability, true)}
              onDefenseChange={onDefenseChange}
              onTempModifiersChange={onTempModifiersChange}
            />
          ))}
        </div>
      </div>
    </Card>
  );
}
