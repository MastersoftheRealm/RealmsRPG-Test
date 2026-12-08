/**
 * Ability Types
 * ==============
 * Core ability score types for characters and creatures
 */

/** The six core ability scores. This object is the only key literal. */
export const ABILITIES = {
  strength: 'strength',
  vitality: 'vitality',
  agility: 'agility',
  acuity: 'acuity',
  intelligence: 'intelligence',
  charisma: 'charisma',
} as const;
export type AbilityName = (typeof ABILITIES)[keyof typeof ABILITIES];
export const ABILITY_ORDER: readonly AbilityName[] = Object.freeze(Object.values(ABILITIES));
export function isAbilityName(value: string): value is AbilityName {
  return (ABILITY_ORDER as readonly string[]).includes(value);
}

/** Ability scores object */
export interface Abilities {
  strength: number;
  vitality: number;
  agility: number;
  acuity: number;
  intelligence: number;
  charisma: number;
}

/** Default ability scores */
export const DEFAULT_ABILITIES: Abilities = {
  strength: 0,
  vitality: 0,
  agility: 0,
  acuity: 0,
  intelligence: 0,
  charisma: 0,
};

/** Defense types that map to abilities */
export type DefenseName =
  | 'might' // strength
  | 'fortitude' // vitality
  | 'reflex' // agility
  | 'discernment' // acuity
  | 'mentalFortitude' // intelligence
  | 'resolve'; // charisma

/** Defense bonuses from skills/feats */
export interface DefenseBonuses {
  might: number;
  fortitude: number;
  reflex: number;
  discernment: number;
  mentalFortitude: number;
  resolve: number;
}
