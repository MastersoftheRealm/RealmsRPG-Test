/**
 * Shared part TP calculation for powers and techniques.
 * Used by library PartData mapping and calculator chip formatters (SA-4-17).
 */

import type { CodexPowerPart } from '@/types/codex';

export type PartTpVariant = 'power' | 'technique';

/** Whole-number Training Points. A value already on an integer stays there. */
function roundUpTrainingPoints(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const nearest = Math.round(value);
  if (Math.abs(value - nearest) < 1e-6) return nearest;
  return Math.ceil(value);
}

/**
 * Lowest option level at or above `usedLevel` whose `rate * level` is a whole
 * number. Level 0 is unused and stays 0. A zero rate stays at the used level.
 * 0.5 per level used at 3 → 4. 0.25 per level used at 3 → 4.
 */
export function optionLevelForWholeTrainingPoints(rate: number, usedLevel: number): number {
  if (!Number.isFinite(usedLevel)) return 0;
  const used = Math.max(0, Math.trunc(usedLevel));
  if (used === 0) return 0;
  if (!Number.isFinite(rate) || rate === 0) return used;
  const limit = used + 10000;
  for (let level = used; level <= limit; level += 1) {
    const tp = rate * level;
    if (Number.isFinite(tp) && Math.abs(tp - Math.round(tp)) < 1e-6) return level;
  }
  return used;
}

export type CodexPartTpDef = Pick<
  CodexPowerPart,
  'name' | 'base_tp' | 'op_1_tp' | 'op_2_tp' | 'op_3_tp'
> & { id: CodexPowerPart['id'] | number };

type PartTpLevels = {
  op_1_lvl?: number | undefined;
  op_2_lvl?: number | undefined;
  op_3_lvl?: number | undefined;
};

/**
 * Unrounded base and each option product. Every option, including technique
 * Additional Damage option 1, stays in the sum that rounds up once.
 */
function partTrainingPointTerms(
  def: Pick<CodexPartTpDef, 'base_tp' | 'op_1_tp' | 'op_2_tp' | 'op_3_tp'>,
  levels: PartTpLevels,
): { base: number; opt1: number; opt2: number; opt3: number } {
  const l1 = levels.op_1_lvl ?? 0;
  const l2 = levels.op_2_lvl ?? 0;
  const l3 = levels.op_3_lvl ?? 0;

  return {
    base: def.base_tp || 0,
    opt1: (def.op_1_tp || 0) * l1,
    opt2: (def.op_2_tp || 0) * l2,
    opt3: (def.op_3_tp || 0) * l3,
  };
}

/**
 * Unrounded base + option sum for `tpRaw`. Published TP uses
 * `computePartTrainingPoints`, which rounds that sum up once.
 */
export function computePartTrainingPointsRaw(
  def: Pick<CodexPartTpDef, 'id' | 'name' | 'base_tp' | 'op_1_tp' | 'op_2_tp' | 'op_3_tp'>,
  levels: PartTpLevels,
  variant: PartTpVariant = 'power',
): number {
  // Powers and techniques share this round-up. Callers still pass which one asked.
  void variant;
  const terms = partTrainingPointTerms(def, levels);
  return terms.base + terms.opt1 + terms.opt2 + terms.opt3;
}

/** Option levels after the whole-number Training Point bump. Level 0 stays unused. */
export function publishedTrainingPointLevels(
  def: Pick<CodexPartTpDef, 'op_1_tp' | 'op_2_tp' | 'op_3_tp'>,
  levels: PartTpLevels,
): { op1: number; op2: number; op3: number } {
  return {
    op1: optionLevelForWholeTrainingPoints(def.op_1_tp || 0, levels.op_1_lvl ?? 0),
    op2: optionLevelForWholeTrainingPoints(def.op_2_tp || 0, levels.op_2_lvl ?? 0),
    op3: optionLevelForWholeTrainingPoints(def.op_3_tp || 0, levels.op_3_lvl ?? 0),
  };
}

/**
 * Published Training Points for one part. Each option is raised to the lowest
 * level whose TP is a whole number, the base is included once, and a fractional
 * base rounds the total up. Callers that repeat the part across powers must use
 * `buildRequiredProficiencies` so the base is not paid again.
 */
export function computePartTrainingPoints(
  def: Pick<CodexPartTpDef, 'id' | 'name' | 'base_tp' | 'op_1_tp' | 'op_2_tp' | 'op_3_tp'>,
  levels: PartTpLevels,
  variant: PartTpVariant = 'power',
): number {
  // Powers and techniques share this round-up. Callers still pass which one asked.
  void variant;
  const published = publishedTrainingPointLevels(def, levels);
  return roundUpTrainingPoints(
    (def.base_tp || 0) +
      (def.op_1_tp || 0) * published.op1 +
      (def.op_2_tp || 0) * published.op2 +
      (def.op_3_tp || 0) * published.op3,
  );
}
