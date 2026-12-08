/** Shared columnar metadata for official_* / user_* library tables (no mapper imports). */

export const COLUMNAR_LIBRARY_TYPES = [
  'powers',
  'techniques',
  'empowered-techniques',
  'items',
  'creatures',
] as const;

export type ColumnarLibraryType = (typeof COLUMNAR_LIBRARY_TYPES)[number];

/** Supabase table per columnar user library type (`user_powers`, etc.). */
export const USER_LIBRARY_COLUMNAR_TABLES: Record<ColumnarLibraryType, string> = {
  powers: 'user_powers',
  techniques: 'user_techniques',
  'empowered-techniques': 'user_empowered_techniques',
  items: 'user_items',
  creatures: 'user_creatures',
};

export const OFFICIAL_LIBRARY_COLUMNAR_TABLES = {
  powers: 'official_powers',
  techniques: 'official_techniques',
  'empowered-techniques': 'official_empowered_techniques',
  items: 'official_items',
  creatures: 'official_creatures',
} as const satisfies Record<ColumnarLibraryType, string>;

export const LIBRARY_SCALAR_KEYS: Record<ColumnarLibraryType, readonly string[]> = {
  powers: [
    'name',
    'description',
    'actionType',
    'isReaction',
    'innate',
    'rangeSteps',
    'durationType',
    'durationValue',
    'areaType',
    'areaLevel',
    'damage',
    'imageId',
    'imageUrl',
  ],
  techniques: [
    'name',
    'description',
    'actionType',
    'rangeSteps',
    'durationType',
    'durationValue',
    'damage',
    'imageId',
    'imageUrl',
  ],
  'empowered-techniques': [
    'name',
    'description',
    'actionType',
    'rangeSteps',
    'durationType',
    'durationValue',
    'damage',
    'imageId',
    'imageUrl',
  ],
  items: [
    'name',
    'description',
    'type',
    'rarity',
    'armorValue',
    'damageReduction',
    'rangeSteps',
    'isTwoHanded',
    'abilityRequirement',
    'costs',
    'damage',
    'properties',
    'agilityReduction',
    'criticalRangeIncrease',
    'shieldDR',
    'shieldDamage',
    'imageId',
    'imageUrl',
  ],
  creatures: [
    'name',
    'description',
    'level',
    'type',
    'size',
    'hitPoints',
    'energyPoints',
    'imageId',
    'imageUrl',
  ],
};

export const LIBRARY_BODY_TO_CAMEL: Record<string, string> = {
  action_type: 'actionType',
  is_reaction: 'isReaction',
  armor_value: 'armorValue',
  damage_reduction: 'damageReduction',
  hit_points: 'hitPoints',
  energy_points: 'energyPoints',
  range_steps: 'rangeSteps',
  duration_type: 'durationType',
  duration_value: 'durationValue',
  area_type: 'areaType',
  area_level: 'areaLevel',
  is_two_handed: 'isTwoHanded',
  ability_requirement: 'abilityRequirement',
  agility_reduction: 'agilityReduction',
  critical_range_increase: 'criticalRangeIncrease',
  shield_dr: 'shieldDR',
  shield_damage: 'shieldDamage',
  image_id: 'imageId',
  image_url: 'imageUrl',
};
