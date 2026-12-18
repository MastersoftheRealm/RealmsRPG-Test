/**
 * Character sheet movement reference (GAME_RULES).
 * Jump, climb, swim, and fall-damage dice as shown on the Notes tab.
 */

function upMin1(v: number): number {
  return Math.max(1, Math.ceil(v));
}

export function jumpHorizontalSpaces(strength: number, agility: number): number {
  return upMin1(Math.max(strength, agility));
}

export function jumpVerticalSpaces(strength: number, agility: number): number {
  return upMin1(Math.max(strength, agility) / 2);
}

export function climbSpeedSpaces(strength: number): number {
  return upMin1(strength / 2);
}

export function swimSpeedSpaces(strength: number, vitality: number): number {
  return upMin1(Math.max(strength, vitality) / 2);
}

export function fallWeightCategoryKg(weightKg: number): number {
  return Math.max(200, Math.ceil(weightKg / 200) * 200);
}

function fallDamageDiceCount(weightKg: number): number {
  return Math.min(Math.ceil(weightKg / 200) || 1, 4);
}

export function fallDamageDice(weightKg: number): string {
  return `${fallDamageDiceCount(weightKg)}d4`;
}
