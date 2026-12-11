/**
 * Ability Editor (AbilityScoreEditor)
 * ====================================
 * Shared component for viewing and editing abilities.
 * Used in character creator, character sheet (edit mode), and creature creator.
 *
 * Point Costs:
 * - Increases to +4 and below: 1 point each (0→1 … 3→4)
 * - Increases from +4 to +5 and above: 2 points each (+4 total = 4 pts, +5 = 6, +6 = 8, etc.)
 * - Negative abilities give points back (1 per point)
 *
 * Constraints vary by context:
 * - Character Creator: max +3, min -2, max negative sum -3
 * - Character Sheet: higher max based on level, no negative sum constraint
 * - Creature Creator: max from core_rules (default +10), min -4, no negative sum constraint
 */

'use client';

import { useMemo } from 'react';
import { cn, formatBonus } from '@/lib/utils';
import {
  PointStatus,
  DecrementButton,
  IncrementButton,
  AbilityScoreGrid,
  WordHelpTip,
  CREATOR_ALLOCATION_GRID_CLASS,
  CREATOR_ALLOCATION_TILE_SHELL_CLASS,
  CREATOR_ALLOCATION_TILE_CLASS,
  CREATOR_ALLOCATION_LABEL_WRAPPER_CLASS,
  CREATOR_ALLOCATION_LABEL_CLASS,
  CREATOR_ALLOCATION_STEPPER_ROW_CLASS,
  creatorAllocationValueClass,
} from '@/components/patterns';
import { ABILITY_ORDER, type AbilityName, type Abilities } from '@/types';
import { ABILITY_ABBR, ABILITY_DISPLAY_NAMES } from '@/lib/game/constants';
import { calculateAbilityScoreCost, getAbilityIncreaseCost } from '@/lib/game/formulas';
import { getAbilityHelp } from '@/lib/tooltips/tooltip-text';

export interface AbilityScoreEditorProps {
  /** Current ability values */
  abilities: Abilities;
  /** Total points available for allocation */
  totalPoints: number;
  /** Callback when an ability changes */
  onAbilityChange: (ability: AbilityName, value: number) => void;
  /** Maximum value an ability can be (default: 3) */
  maxAbility?: number | undefined;
  /** Minimum value an ability can be (default: -2) */
  minAbility?: number | undefined;
  /** Maximum total negative sum allowed (default: -3, set to null to disable) */
  maxNegativeSum?: number | null | undefined;
  /** Whether the component is in edit mode (default: true) */
  isEditMode?: boolean | undefined;
  /** Power archetype ability name (for purple highlight) */
  powerAbility?: AbilityName | undefined;
  /** Martial archetype ability name (for red highlight) */
  martialAbility?: AbilityName | undefined;
  /** Path secondary recommended ability (pill when distinct from power/martial) */
  secondaryAbility?: AbilityName | undefined;
  /** DEPRECATED: Use powerAbility/martialAbility instead */
  highlightedAbilities?: AbilityName[] | undefined;
  /** Compact layout — short names; 2-col phone / 3-col sm / 6-col lg (default: false) */
  compact?: boolean | undefined;
  /** Hide the points status bar for custom header (default: false) */
  hidePointsStatus?: boolean | undefined;
  /** Whether high abilities (4+) cost 2 points each (default: true) */
  useHighAbilityCost?: boolean | undefined;
  /** sheet = character-sheet tile row; default = legacy card grid with descriptions */
  variant?: 'default' | 'sheet' | undefined;
}

/** Show the next-increase cost while a further step exists, including when points block +. */
export function abilityNextCostVisible(
  increaseCost: number,
  value: number,
  maxAbility: number,
): boolean {
  return increaseCost > 1 && value < maxAbility;
}

export function AbilityScoreEditor({
  abilities,
  totalPoints,
  onAbilityChange,
  maxAbility = 3,
  minAbility = -2,
  maxNegativeSum = -3,
  isEditMode = true,
  powerAbility,
  martialAbility,
  secondaryAbility,
  highlightedAbilities = [],
  compact = false,
  hidePointsStatus = false,
  useHighAbilityCost = true,
  variant = 'default',
}: AbilityScoreEditorProps) {
  // Calculate points spent (considering high ability cost)
  const spentPoints = useMemo(() => {
    return ABILITY_ORDER.reduce((sum, ability) => {
      const value = abilities[ability] || 0;
      return sum + (useHighAbilityCost ? calculateAbilityScoreCost(value) : value);
    }, 0);
  }, [abilities, useHighAbilityCost]);

  // Calculate negative sum (for constraint checking)
  const negativeSum = useMemo(() => {
    return ABILITY_ORDER.reduce((sum, ability) => {
      const val = abilities[ability] || 0;
      return val < 0 ? sum + val : sum;
    }, 0);
  }, [abilities]);

  const remainingPoints = totalPoints - spentPoints;

  const canIncrease = (ability: AbilityName) => {
    if (!isEditMode) return false;
    const current = abilities[ability] || 0;
    if (current >= maxAbility) return false;
    const cost = useHighAbilityCost ? getAbilityIncreaseCost(current) : 1;
    return remainingPoints >= cost;
  };

  const canDecrease = (ability: AbilityName) => {
    if (!isEditMode) return false;
    const current = abilities[ability] || 0;
    if (current <= minAbility) return false;
    // Check negative sum constraint (if enabled)
    if (maxNegativeSum !== null && current <= 0 && negativeSum <= maxNegativeSum) {
      return false;
    }
    return true;
  };

  return (
    <div className={cn('space-y-3', compact && 'space-y-2')}>
      {!hidePointsStatus && (
        <PointStatus total={totalPoints} spent={spentPoints} variant="block" showCalculation />
      )}

      {variant === 'sheet' ? (
        <AbilityScoreGrid
          abilities={abilities}
          powerAbility={powerAbility}
          martialAbility={martialAbility}
          secondaryAbility={secondaryAbility}
          mode={isEditMode ? 'edit' : 'display'}
          onAbilityChange={onAbilityChange}
          canIncrease={canIncrease}
          canDecrease={canDecrease}
          getIncreaseCost={
            isEditMode && useHighAbilityCost
              ? (ability) => getAbilityIncreaseCost(abilities[ability] || 0)
              : undefined
          }
        />
      ) : (
        <div
          className={cn(
            compact
              ? CREATOR_ALLOCATION_GRID_CLASS
              : 'grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6',
          )}
        >
          {ABILITY_ORDER.map((ability) => {
            const value = abilities[ability] || 0;
            const name = ABILITY_DISPLAY_NAMES[ability];
            const shortName = ABILITY_ABBR[ability];
            const isPowerAbility = powerAbility === ability;
            const isMartialAbility = martialAbility === ability;
            const isLegacyHighlight =
              !powerAbility && !martialAbility && highlightedAbilities.includes(ability);
            const increaseCost = useHighAbilityCost ? getAbilityIncreaseCost(value) : 1;
            const canInc = canIncrease(ability);
            const canDec = canDecrease(ability);

            let borderClass = 'border-border-light';
            let bgClass = 'bg-surface';
            if (isPowerAbility) {
              borderClass = 'border-power';
              bgClass = 'bg-power-light/50';
            } else if (isMartialAbility) {
              borderClass = 'border-martial';
              bgClass = 'bg-martial-light/50';
            } else if (isLegacyHighlight) {
              borderClass = 'border-warning-400';
              bgClass = 'bg-warning-50/50 dark:bg-warning-900/20';
            }

            return (
              <div
                key={ability}
                className={compact ? CREATOR_ALLOCATION_TILE_SHELL_CLASS : 'flex min-w-0 flex-col'}
              >
                <div
                  className={cn(
                    compact
                      ? CREATOR_ALLOCATION_TILE_CLASS
                      : 'min-w-0 flex-1 rounded-xl border-2 p-3 transition-all',
                    !compact && 'min-w-0 flex-1',
                    borderClass,
                    bgClass,
                    !isEditMode && 'text-text-muted',
                  )}
                >
                  <div
                    className={
                      compact ? CREATOR_ALLOCATION_LABEL_WRAPPER_CLASS : cn('mb-2 text-center')
                    }
                  >
                    <WordHelpTip
                      content={getAbilityHelp(ability)}
                      label={`About ${name}`}
                      compact={compact}
                      className={
                        compact
                          ? CREATOR_ALLOCATION_LABEL_CLASS
                          : 'w-full justify-center text-sm font-semibold tracking-wide text-text-secondary uppercase'
                      }
                    >
                      {compact ? (
                        <>
                          <span className="lg:hidden">{shortName}</span>
                          <span className="hidden truncate lg:inline">{name}</span>
                        </>
                      ) : (
                        name
                      )}
                    </WordHelpTip>
                  </div>

                  <div
                    className={
                      compact
                        ? CREATOR_ALLOCATION_STEPPER_ROW_CLASS
                        : 'flex min-w-0 items-center justify-center gap-2'
                    }
                  >
                    {isEditMode && (
                      <DecrementButton
                        onClick={() => onAbilityChange(ability, value - 1)}
                        disabled={!canDec}
                        size={compact ? 'sm' : 'md'}
                        title={`Decrease ${name} ability score`}
                      />
                    )}

                    <div
                      className={
                        compact
                          ? creatorAllocationValueClass(value)
                          : cn(
                              'min-w-[3rem] text-center text-2xl font-bold',
                              value > 0
                                ? 'text-success-fg'
                                : value < 0
                                  ? 'text-danger-fg'
                                  : 'text-text-secondary',
                            )
                      }
                    >
                      {formatBonus(value)}
                    </div>

                    {isEditMode && (
                      <IncrementButton
                        onClick={() => onAbilityChange(ability, value + 1)}
                        disabled={!canInc}
                        size={compact ? 'sm' : 'md'}
                        title={
                          abilityNextCostVisible(increaseCost, value, maxAbility)
                            ? `Increase ${name} ability score (cost: ${increaseCost} points)`
                            : `Increase ${name} ability score`
                        }
                      />
                    )}
                  </div>

                  {isEditMode &&
                  useHighAbilityCost &&
                  abilityNextCostVisible(increaseCost, value, maxAbility) ? (
                    <p className="mt-0.5 text-center text-[10px] leading-tight font-medium text-text-muted">
                      Next: {increaseCost} points
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
