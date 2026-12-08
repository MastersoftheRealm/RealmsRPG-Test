/**
 * Calculators Index
 * ==================
 * Export all calculator utilities
 */

// Unified Mechanic Builder (shared by Power, Technique, and future Empowered Technique creators)
export {
  buildMechanicParts,
  type MechanicPartResult,
  type AreaConfig,
  type DurationConfig,
} from './mechanic-builder';

export {
  POWER_CALC_SECTION_BY_NAME,
  POWER_DURATION_TYPE_PART_NAMES,
} from './power-mechanic-constants';

// Power Calculator
export {
  calculatePowerCosts,
  calculatePowerSectionContribution,
  analyzePowerEnergy,
  finalizePowerEnergy,
  computeActionTypeFromSelection as computePowerActionTypeFromSelection,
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

// Power composition / built-in variants (ADR-0029)
export {
  POWER_COMPOSITION_STRUCTURES,
  POWER_COMPOSITION_STRUCTURE_LABELS,
  POWER_RANDOMIZE_DIE_SIDES,
  normalizePowerComposition,
  expandLegacyRandomizeFace,
  isRandomizeDieComplete,
  powerCreatorSaveBlockReason,
  randomizeFacesNotOnDieWarning,
  isPowerCompositionMechanicPart,
  powerCompositionHelpText,
  resolvePowerComposition,
  composedPowerDamage,
  reverseDiscountApplied,
  powerCompositionEnergyLines,
  composedPowerProficiencyParts,
  plainPowerProficiencyParts,
  formatPowerCompositionSummary,
  formatEnergyIntermediate,
  reverseActionDivisorNote,
  powerSpecHasContent,
  type PowerComposition,
  type PowerCompositionStructure,
  type PowerCompositionResolution,
  type PowerVariantSpec,
  type PowerVariantOverrideField,
  type PowerVariantPolarity,
  type ResolvedPowerVariant,
} from './power-composition';

export {
  buildPowerAdvancedCalculationGroups,
  formatDamageEnergyLabel,
} from './power-energy-breakdown';

// Technique Calculator
export {
  calculateTechniqueCosts,
  computeActionTypeFromSelection as computeTechniqueActionTypeFromSelection,
  deriveTechniqueDisplay,
  formatTechniqueDamage,
  type TechniquePartPayload,
} from './technique-calc';

export {
  analyzeTechniqueEnergy,
  buildTechniqueAdvancedCalculationGroups,
  TECHNIQUE_CALC_SECTION_BY_NAME,
} from './technique-energy-breakdown';

export {
  combineTechniqueCostSlices,
  techniqueDamageSectionCostFromAnalysis,
  techniqueManualPartsSectionCost,
  techniqueNamedBadgeCost,
} from './technique-creator-section-costs';

export { noAttackCreatorWarning } from './no-attack-creator-warning';

// Empowered Technique Calculator
export { calculateEmpoweredTechniqueCosts } from './empowered-technique-calc';

export { buildEmpoweredAdvancedCalculationGroups } from './empowered-energy-breakdown';

// Item Calculator
export {
  calculateItemCosts,
  resolveItemMarketPricing,
  resolveWeaponRangeDisplay,
  formatWeaponRangeConfig,
  deriveWeaponRangeConfig,
  weaponRangeSpaceLadder,
  weaponRangeOpLevelFromSpaces,
  weaponRangeLegacyLevel,
  snapWeaponRangeSpaces,
  type WeaponRangeType,
  deriveAgilityReductionFromProperties,
  deriveCriticalRangeIncreaseFromProperties,
  deriveShieldAmountFromProperties,
  resolveShieldBlockDisplay,
  resolveShieldDamageDisplay,
  isGeneralProperty,
  isMechanicProperty,
  filterSavedItemPropertiesForList,
  type ItemPropertyPayload,
  type ItemDamage,
} from './item-calc';

export { buildItemAdvancedCalculationGroups } from './item-cost-breakdown';
