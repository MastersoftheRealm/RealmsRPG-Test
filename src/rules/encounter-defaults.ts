/**
 * Encounter placeholder vitals used when a combatant record omits Health,
 * Energy, or Evasion. These are the same numbers the encounter UI already showed.
 */

export const ENCOUNTER_DEFAULTS = {
  MAX_HEALTH: 20,
  CURRENT_HEALTH: 20,
  MAX_ENERGY: 10,
  CURRENT_ENERGY: 10,
  EVASION: 10,
} as const;
