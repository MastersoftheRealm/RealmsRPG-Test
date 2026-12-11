import {
  ABILITY_ABBR,
  ABILITY_DISPLAY_NAMES,
  ABILITY_LIMITS,
  DEFENSE_DISPLAY_NAMES,
} from '@/lib/game/constants';
import { cn } from '@/lib/utils';
import type { Abilities, AbilityName, DefenseSkills } from '@/types';

/** Sheet tip touch: hug on fine pointer; Standard min-h (no min-w) on coarse — ADR-0023. */
const SHEET_TIP_TOUCH_CLASS =
  'min-h-0 min-w-0 [@media(pointer:coarse)]:min-h-[var(--touch-target-min,44px)]';

/** Sheet tip: defense/ability name labels. Full GAME_RULES words; wrap inside the tile (C2).
 * Two-line min height keeps Mental Fortitude's score on the same row as the other defenses.
 * It follows the touch min-h so fine-pointer `min-h-0` does not cancel it. */
export const SHEET_STAT_TIP_CLASS = cn(
  'flex w-full min-w-0 self-stretch flex-col items-center justify-start',
  'px-0.5 text-center text-sm font-semibold uppercase leading-tight tracking-wide',
  'text-text-secondary whitespace-normal',
  SHEET_TIP_TOUCH_CLASS,
  'min-h-[2.75rem]',
);

/** Defense Score value tip — keep large glance number. */
export const SHEET_SCORE_TIP_CLASS = cn(
  'text-2xl font-bold leading-none tabular-nums',
  SHEET_TIP_TOUCH_CLASS,
);

/** Shared tile chrome — label glued to value; row siblings share height via grid stretch. */
export const SHEET_STAT_TILE_CLASS =
  'flex h-full min-w-0 flex-col items-center justify-start gap-2 px-2.5 py-3 rounded-xl border';

/** C3/C5: full names fit at 2-col phone / 3-col sm / 6-col lg (same tracks as AbilityScoreGrid). */
export const SHEET_STAT_GRID_CLASS =
  'grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 md:gap-3';

/** Creator skill/ability/defense allocation — one grid + tile chrome (character/creature/guided). */
export const CREATOR_ALLOCATION_GRID_CLASS =
  'grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6';

export const CREATOR_ALLOCATION_TILE_SHELL_CLASS = 'flex min-w-0 flex-col';

/**
 * One allocation tile. Tall enough for a label and a horizontal stepper, not a square:
 * `aspect-square` on a 6-column track left a band of empty space around two lines.
 */
export const CREATOR_ALLOCATION_TILE_CLASS =
  'flex min-h-[5.75rem] w-full min-w-0 flex-col items-center justify-center gap-1.5 rounded-lg border border-border-light bg-surface px-2 py-2.5 transition-all';

export const CREATOR_ALLOCATION_LABEL_WRAPPER_CLASS = 'mb-0.5 text-center';

export const CREATOR_ALLOCATION_LABEL_CLASS =
  'w-full justify-center text-xs leading-tight font-semibold tracking-wide text-text-secondary uppercase';

export const CREATOR_ALLOCATION_STEPPER_ROW_CLASS =
  'flex min-w-0 items-center justify-center gap-1';

export function creatorAllocationValueClass(value: number): string {
  return cn(
    'min-w-[2rem] text-center text-lg font-bold',
    value > 0 ? 'text-success-fg' : value < 0 ? 'text-danger-fg' : 'text-text-secondary',
  );
}

export const ABILITY_INFO: Record<
  AbilityName,
  { name: string; shortName: string; defenseKey: keyof DefenseSkills }
> = {
  strength: {
    name: ABILITY_DISPLAY_NAMES.strength,
    shortName: ABILITY_ABBR.strength,
    defenseKey: 'might',
  },
  vitality: {
    name: ABILITY_DISPLAY_NAMES.vitality,
    shortName: ABILITY_ABBR.vitality,
    defenseKey: 'fortitude',
  },
  agility: {
    name: ABILITY_DISPLAY_NAMES.agility,
    shortName: ABILITY_ABBR.agility,
    defenseKey: 'reflex',
  },
  acuity: {
    name: ABILITY_DISPLAY_NAMES.acuity,
    shortName: ABILITY_ABBR.acuity,
    defenseKey: 'discernment',
  },
  intelligence: {
    name: ABILITY_DISPLAY_NAMES.intelligence,
    shortName: ABILITY_ABBR.intelligence,
    defenseKey: 'mentalFortitude',
  },
  charisma: {
    name: ABILITY_DISPLAY_NAMES.charisma,
    shortName: ABILITY_ABBR.charisma,
    defenseKey: 'resolve',
  },
};

export const DEFENSE_INFO: Record<keyof DefenseSkills, { name: string; shortName: string }> = {
  might: { name: DEFENSE_DISPLAY_NAMES.might, shortName: 'MGT' },
  fortitude: { name: DEFENSE_DISPLAY_NAMES.fortitude, shortName: 'FOR' },
  reflex: { name: DEFENSE_DISPLAY_NAMES.reflex, shortName: 'REF' },
  discernment: { name: DEFENSE_DISPLAY_NAMES.discernment, shortName: 'DIS' },
  mentalFortitude: { name: DEFENSE_DISPLAY_NAMES.mentalFortitude, shortName: 'MNT' },
  resolve: { name: DEFENSE_DISPLAY_NAMES.resolve, shortName: 'RES' },
};

export const ABILITY_CONSTRAINTS = {
  /** Ability scores never go below −2. Temp modifiers are a separate control. */
  MIN_ABILITY: -2,
  /** Total of negative ability scores cannot go below −3. */
  MAX_NEGATIVE_SUM: -3,
  /**
   * Creator / admin level-1 mirror only (`getMaxAbility(1) === 3`).
   * The player sheet does not use this ladder (86e3k01q7).
   */
  getMaxAbility: (level: number): number => {
    if (level <= 1) return 3;
    if (level <= 3) return 4;
    if (level <= 6) return 5;
    if (level <= 9) return 6;
    if (level <= 12) return 7;
    if (level <= 15) return 8;
    return 9;
  },
  getMaxDefenseSkill: (level: number): number => level,
};

/** Player sheet increase ceiling. No level ladder — hard cap is +10. */
export const SHEET_ABILITY_MAX = ABILITY_LIMITS.MAX_ABSOLUTE;

/**
 * Spend hint. Doubling after +4 stays. Written hard caps stay −2 and +10.
 * Does not present +5 as a maximum.
 */
export function sheetAbilityBudgetHint(
  defenseIncreaseCost: number,
  maxDefenseSkill: number,
): string {
  return `Above +4 costs 2 ability points (hard caps −2 / +10). Defense: ${defenseIncreaseCost}sp per +1 (max +${maxDefenseSkill})`;
}

export function sheetAbilityIncreaseTitle(
  canIncrease: boolean,
  baseValue: number,
  cost: number,
): string {
  if (canIncrease) return `Cost: ${cost} point${cost > 1 ? 's' : ''}`;
  if (baseValue >= SHEET_ABILITY_MAX) return 'Hard cap +10';
  return 'Not enough ability points';
}

export function canDecreaseAbility(abilities: Abilities, abilityName: AbilityName): boolean {
  const currentValue = abilities[abilityName] ?? 0;
  const newValue = currentValue - 1;

  if (newValue < ABILITY_CONSTRAINTS.MIN_ABILITY) return false;

  if (newValue < 0) {
    const currentNegSum = Object.values(abilities)
      .filter((v): v is number => typeof v === 'number' && v < 0)
      .reduce((sum, v) => sum + v, 0);

    let newNegSum: number;
    if (currentValue < 0) {
      newNegSum = currentNegSum - 1;
    } else {
      newNegSum = currentNegSum + newValue;
    }

    if (newNegSum < ABILITY_CONSTRAINTS.MAX_NEGATIVE_SUM) return false;
  }

  return true;
}
