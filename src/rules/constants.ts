/**
 * Game Constants
 * ===============
 * Centralized game constants for RealmsRPG
 * Ported from public/js/shared/game-formulas.js
 */

import type { AbilityName, ArchetypeCategory, ArchetypeConfig, DefenseName } from '@/types';

/** Shared constants for characters and creatures */
export const SHARED_CONSTANTS = {
  BASE_ABILITY_POINTS: 7,
  ABILITY_POINTS_PER_3_LEVELS: 1,
  SKILL_POINTS_PER_LEVEL: 3,
  BASE_PROFICIENCY: 2,
  PROFICIENCY_PER_5_LEVELS: 1,
  HIT_ENERGY_PER_LEVEL: 12,
} as const;

/** Player character specific constants */
export const PLAYER_CONSTANTS = {
  BASE_HIT_ENERGY: 18,
  BASE_HEALTH: 12,
  BASE_TRAINING_POINTS: 22,
  TP_PER_LEVEL_MULTIPLIER: 2,
} as const;

/** Level-1 starting Currency (GAME_RULES). Shared by character create. */
export const CHARACTER_STARTING_CURRENCY = 200;

/** Creature/NPC specific constants */
export const CREATURE_CONSTANTS = {
  BASE_HIT_ENERGY: 30,
  BASE_TRAINING_POINTS: 22,
  TP_PER_LEVEL: 2,
  BASE_SKILL_POINTS: 5,
  SKILL_POINTS_PER_LEVEL: 3,
  BASE_FEAT_POINTS: 4,
  FEAT_POINTS_PER_LEVEL: 1,
  BASE_CURRENCY: 200,
  CURRENCY_GROWTH: 1.45,
} as const;

/** Ability score limits */
export const ABILITY_LIMITS = {
  MIN: -2,
  MAX_STARTING: 3,
  /** Total of negative ability scores cannot go below −3 (ABILITY_RULES.maxTotalNegative). */
  MAX_TOTAL_NEGATIVE: -3,
  /** Hard cap for player characters (no level-based cap; cost doubling at 4+ is the soft cap) */
  MAX_ABSOLUTE: 10,
  /** Hard cap for creatures/NPCs */
  MAX_ABSOLUTE_CREATURE: 10,
  /** Abilities cost 2 per point at this value and above (4→5 costs 2, 3→4 costs 1) */
  COST_INCREASE_THRESHOLD: 4,
  /** Creature ability floor (no core_rules field yet; independent of character MIN -2) */
  MIN_ABSOLUTE_CREATURE: -4,
} as const;

/** Archetype configurations (level 1 starting values) */
export const ARCHETYPE_CONFIGS: Record<ArchetypeCategory, ArchetypeConfig> = {
  power: {
    featLimit: 0, // No bonus archetype feats (total = level)
    armamentMax: 3, // Martial Prof 0 → Armament Prof 3
    innateEnergy: 16, // L1 Innate Energy budget (Threshold 8 × Pools 2)
    innateThreshold: 8,
    innatePools: 2,
    proficiency: { martial: 0, power: 2 },
    trainingPointBonus: 0,
  },
  'powered-martial': {
    featLimit: 1, // +1 bonus from martial proficiency joining
    armamentMax: 8, // Martial Prof 1 → Armament Prof 8
    innateEnergy: 6, // L1 Innate Energy (Threshold 6 × Pools 1)
    innateThreshold: 6,
    innatePools: 1,
    proficiency: { martial: 1, power: 1 },
    trainingPointBonus: 0,
  },
  martial: {
    featLimit: 2, // +2 bonus archetype feats at level 1
    armamentMax: 12, // Martial Prof 2 → Armament Prof 12
    innateEnergy: 0,
    innateThreshold: 0,
    innatePools: 0,
    proficiency: { martial: 2, power: 0 },
    trainingPointBonus: 0,
  },
} as const;

/** Item property derivation (weapon range ladders from property option levels). */
export const ITEM_PROPERTY_CONSTANTS = {
  RANGE_BASE_SPACES: 8,
  RANGE_SPACES_PER_LEVEL: 8,
  RANGE_MAX_SPACES: 64,
  THROWN_BASE_SPACES: 3,
  THROWN_SPACES_PER_LEVEL: 2,
  THROWN_MAX_SPACES: 35,
  REACH_BASE_SPACES: 2,
  REACH_SPACES_PER_LEVEL: 1,
  REACH_MAX_SPACES: 6,
} as const;

/**
 * Martial proficiency → max armament Training Points.
 * Extends beyond L1 archetype tiers (martial prof 3+).
 */
export const ARMAMENT_PROFICIENCY_TABLE: ReadonlyArray<{
  martialProf: number;
  armamentMax: number;
}> = [
  { martialProf: 0, armamentMax: ARCHETYPE_CONFIGS.power.armamentMax },
  { martialProf: 1, armamentMax: ARCHETYPE_CONFIGS['powered-martial'].armamentMax },
  { martialProf: 2, armamentMax: ARCHETYPE_CONFIGS.martial.armamentMax },
  { martialProf: 3, armamentMax: 15 },
  { martialProf: 4, armamentMax: 18 },
  { martialProf: 5, armamentMax: 21 },
  { martialProf: 6, armamentMax: 24 },
];

/** Default combat values */
export const COMBAT_DEFAULTS = {
  BASE_SPEED: 6,
  BASE_EVASION: 10,
  BASE_DEFENSE: 10,
  /** Score = 10 + Bonus (GAME_RULES "The Score Pattern"): Defense, Potency, Skill Score. */
  BASE_SCORE: 10,
  /** Critical Range is +10 over the target Defense / Evasion (GAME_RULES "Critical Hits"). */
  CRITICAL_RANGE_OVER_TARGET: 10,
} as const;

/** Action Points: 4 per round (GAME_RULES "Action Points"); tracker allows a headroom cap. */
export const ACTION_POINT_DEFAULTS = {
  PER_ROUND: 4,
  MAX_TRACKED: 10,
} as const;

/** Six Abilities + Six Defenses for feat requirements and sorting. Display names per GAME_RULES. */
export const ABILITIES_AND_DEFENSES = [
  'Strength',
  'Vitality',
  'Agility',
  'Acuity',
  'Intelligence',
  'Charisma',
  'Might',
  'Fortitude',
  'Reflexes',
  'Discernment',
  'Mental Fortitude',
  'Resolve',
] as const;

/** Defense display names — SoT is `ABILITIES_AND_DEFENSES` (no "Mental Fort." / "Reflex"). */
export const DEFENSE_DISPLAY_NAMES: Record<DefenseName, string> = {
  might: ABILITIES_AND_DEFENSES[6],
  fortitude: ABILITIES_AND_DEFENSES[7],
  reflex: ABILITIES_AND_DEFENSES[8],
  discernment: ABILITIES_AND_DEFENSES[9],
  mentalFortitude: ABILITIES_AND_DEFENSES[10],
  resolve: ABILITIES_AND_DEFENSES[11],
};

/** Ability display names — indexes 0–5 of `ABILITIES_AND_DEFENSES`. */
export const ABILITY_DISPLAY_NAMES: Record<AbilityName, string> = {
  strength: ABILITIES_AND_DEFENSES[0],
  vitality: ABILITIES_AND_DEFENSES[1],
  agility: ABILITIES_AND_DEFENSES[2],
  acuity: ABILITIES_AND_DEFENSES[3],
  intelligence: ABILITIES_AND_DEFENSES[4],
  charisma: ABILITIES_AND_DEFENSES[5],
};

export const ABILITY_ABBR: Record<AbilityName, string> = {
  strength: 'STR',
  vitality: 'VIT',
  agility: 'AGI',
  acuity: 'ACU',
  intelligence: 'INT',
  charisma: 'CHA',
};
