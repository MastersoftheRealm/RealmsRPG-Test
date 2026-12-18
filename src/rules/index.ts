/**
 * Pure rules engine barrel (`src/rules/`).
 * =================================================
 * Canonical export surface for game math and calculators (M4 Wave 1 / B1a).
 */

export * from './action-type';
export * from './archetype-display';
export * from './archetype-edit';
export * from './archetype-path';
export * from './calculations';
export * from './character-legality';
export * from './codex-base-skill';
export * from './constants';
export * from './crafting-utils';
export * from './creator-constants';
export * from './creature-ability-bounds';
export * from './creature-feat-cost';
export * from './creature-inventory';
export * from './creature-level-display';
export * from './creature-power-instances';
export * from './dedupe-saved-parts';
export * from './dice-splits';
export * from './empowered-energy-breakdown';
export * from './empowered-overlap-parts';
export * from './empowered-saved-record';
export * from './empowered-technique-calc';
export * from './encounter-defaults';
export * from './encounter-utils';
export * from './equipment-equipped';
export * from './feat-requirements';
export * from './formulas';
export * from './innate-eligibility';
export * from './item-calc';
export * from './item-cost-breakdown';
export * from './leveled-feats';
export * from './loadout-entries';
export * from './mechanic-builder';
export * from './merge-core-rules';
export * from './movement-reference';
export * from './no-attack-creator-warning';
export * from './part-percent-display';
export * from './part-training-points';
export * from './path-ability-labels';
export * from './path-recommendation-index';
export * from './path-validation';
export {
  computeActionTypeFromSelection as computePowerActionTypeFromSelection,
  calculatePowerCosts,
  calculatePowerSectionContribution,
  analyzePowerEnergy,
  finalizePowerEnergy,
  formatPowerRangeFromSteps,
  deriveRange,
  deriveArea,
  deriveDuration,
  getAreaPartForDisplay,
  formatAreaForDisplay,
  derivePowerDisplay,
  formatPowerDamage,
  type PowerPartPayload,
  type PowerDocument,
} from './power-calc';
export * from './power-composition';
export * from './power-energy-breakdown';
export * from './power-mechanic-constants';
export * from './proficiencies';
export * from './recovery-quarters';
export * from './resolve-armor-damage-reduction';
export * from './rules-version';
export * from './saved-part-id';
export * from './size-table';
export * from './skill-allocation';
export * from './skill-allocation-add';
export * from './suggested-abilities';
export * from './targeted-defenses';
export {
  calculateTechniqueCosts,
  computeActionTypeFromSelection as computeTechniqueActionTypeFromSelection,
  deriveTechniqueDisplay,
  formatTechniqueDamage,
  type TechniquePartPayload,
} from './technique-calc';
export * from './technique-creator-section-costs';
export * from './technique-energy-breakdown';
export * from './unarmed-prowess';
export * from './weapon-attack-ability';
