/**
 * Skill Constants
 * ===============
 * Shared constants for skill-related functionality across the app.
 * Used by: SkillRow, add-skill-modal, add-sub-skill-modal, skills-section
 */

import { ABILITY_ORDER } from '@/types';
import { ABILITY_ABBR, ABILITY_DISPLAY_NAMES } from '@/lib/game/constants';

/** Ability options with abbreviations (for compact displays like tables) */
export const ABILITY_OPTIONS = ABILITY_ORDER.map((value) => ({
  value,
  label: ABILITY_ABBR[value],
}));

/** Ability options with full names (for filter dropdowns) */
export const ABILITY_FILTER_OPTIONS = ABILITY_ORDER.map((value) => ({
  value,
  label: ABILITY_DISPLAY_NAMES[value],
}));
