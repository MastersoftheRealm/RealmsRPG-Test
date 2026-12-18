/**
 * Item Calculation Utilities
 * ===========================
 * Ported from public/js/calculators/item-calc.js
 * Provides cost calculation and display helpers for items.
 */

import { PROPERTY_IDS, GENERAL_PROPERTY_IDS, GENERAL_PROPERTY_NAMES } from '@/lib/id-constants';
import { findByIdOrName, type HasIdAndName } from '@/lib/utils';
import { ITEM_PROPERTY_CONSTANTS } from './constants';
import type { WeaponRangeType } from './creator-constants';
import {
  compactResolvedWeaponRange,
  formatDamageDisplay,
  normalizeRangeDisplay,
} from '@/lib/utils/string';
import type { CodexItemProperty } from '@/types/codex';
import type { ItemProperty } from '@/types/codex';
import { computePartTrainingPoints } from './part-training-points';

export type { WeaponRangeType };

export type { ItemProperty };

// =============================================================================
// Types
// =============================================================================

/** Creator Advanced Calculations section ids (display-only). */
export type ItemCalcSectionId =
  | 'handedness'
  | 'range'
  | 'abilityUtilized'
  | 'damage'
  | 'armor'
  | 'shield'
  | 'abilityReq'
  | 'base'
  | 'properties';

export interface ItemPropertyPayload {
  id?: number | undefined;
  name?: string | undefined;
  op_1_lvl?: number | undefined;
  property?: ItemProperty | undefined;
  /** Display-only. Advanced Calculations grouping; ignored by cost math. */
  calcSection?: ItemCalcSectionId | undefined;
}

/** Numeric ids are saved refs and fixtures; mapped codex ids are strings. */
export type ItemPropertyTpRow = HasIdAndName &
  Pick<
    CodexItemProperty,
    | 'description'
    | 'base_tp'
    | 'tp_cost'
    | 'op_1_tp'
    | 'base_ip'
    | 'op_1_ip'
    | 'base_c'
    | 'op_1_c'
    | 'mechanic'
  >;

export interface ItemCostResult {
  totalIP: number;
  totalTP: number;
  totalCurrency: number;
}

export interface RarityResult {
  currencyCost: number;
  rarity: string;
}

/** Property C/IP sums plus GAME_RULES market Currency (`currencyCost`) and rarity. */
export interface ItemMarketPricing extends ItemCostResult, RarityResult {
  /** True when at least one property matched the Codex property list. */
  resolvedFromProperties: boolean;
}

/** Optional stored calculator totals (Library `costs` — `totalCurrency` is the C sum, not market price). */
export type ItemStoredCostSums = {
  totalCurrency?: number | undefined;
  totalIP?: number | undefined;
  totalTP?: number | undefined;
};

export interface ProficiencyInfo {
  id: number | string;
  name: string;
  level: number;
  baseTP: number;
  totalTP: number;
  description: string;
}

export interface ItemDamage {
  amount: number | string;
  size: number | string;
  type: string;
}

export interface ItemDocument {
  name?: string | undefined;
  description?: string | undefined;
  armamentType?: 'Weapon' | 'Armor' | 'Shield' | 'Accessory' | undefined;
  properties?: ItemPropertyPayload[] | undefined;
  damage?: ItemDamage[] | undefined;
}

export interface ItemDisplayData {
  name: string;
  armamentType: string;
  description: string;
  rarity: string;
  currencyCost: number;
  goldCost: number; // Legacy alias
  totalIP: number;
  totalTP: number;
  totalCurrency: number;
  range: string;
  damage: string;
  damageReduction: number;
  proficiencies: ProficiencyInfo[];
}

// =============================================================================
// Constants
// =============================================================================

/** IP band picks rarity; `low` is the pricing floor; `currencyMax` is the GAME_RULES band ceiling. */
const RARITY_BRACKETS = [
  { name: 'Common', low: 25, currencyMax: 99, ipLow: 0, ipHigh: 4 },
  { name: 'Uncommon', low: 100, currencyMax: 499, ipLow: 4.01, ipHigh: 6 },
  { name: 'Rare', low: 500, currencyMax: 1499, ipLow: 6.01, ipHigh: 8 },
  { name: 'Epic', low: 1500, currencyMax: 9999, ipLow: 8.01, ipHigh: 11 },
  { name: 'Legendary', low: 10000, currencyMax: 49999, ipLow: 11.01, ipHigh: 14 },
  { name: 'Mythic', low: 50000, currencyMax: 99999, ipLow: 14.01, ipHigh: 16 },
  { name: 'Ascended', low: 100000, currencyMax: Infinity, ipLow: 16.01, ipHigh: Infinity },
] as const;

/** Display rows for the item-creator rarity reference. Strings stay the written GAME_RULES bands. */
const RARITY_REFERENCE_DISPLAY: Record<
  (typeof RARITY_BRACKETS)[number]['name'],
  { ipRange: string; currencyRange: string }
> = {
  Common: { ipRange: '0 – 4', currencyRange: '0–99' },
  Uncommon: { ipRange: '4 – 6', currencyRange: '100–499' },
  Rare: { ipRange: '6 – 8', currencyRange: '500–1,499' },
  Epic: { ipRange: '8 – 11', currencyRange: '1,500–9,999' },
  Legendary: { ipRange: '11 – 14', currencyRange: '10,000–49,999' },
  Mythic: { ipRange: '14 – 16', currencyRange: '50,000–99,999' },
  Ascended: { ipRange: '16+', currencyRange: '100,000+' },
};

export function buildRarityReference(): Array<{
  name: string;
  ipRange: string;
  baseCost: number;
  currencyRange: string;
}> {
  return RARITY_BRACKETS.map((bracket) => ({
    name: bracket.name,
    ipRange: RARITY_REFERENCE_DISPLAY[bracket.name].ipRange,
    baseCost: bracket.low,
    currencyRange: RARITY_REFERENCE_DISPLAY[bracket.name].currencyRange,
  }));
}

/** Property IDs that are driven by dedicated UI (damage, range, DR, etc.) and must not appear in the add-property list on load to avoid duplicating cost/display. */
const MECHANIC_PROPERTY_IDS = new Set<number>([
  PROPERTY_IDS.DAMAGE_REDUCTION,
  PROPERTY_IDS.AGILITY_REDUCTION,
  PROPERTY_IDS.SPLIT_DAMAGE_DICE,
  PROPERTY_IDS.RANGE,
  PROPERTY_IDS.THROWN,
  PROPERTY_IDS.REACH,
  PROPERTY_IDS.FINESSE,
  PROPERTY_IDS.HEAVY,
  PROPERTY_IDS.TWO_HANDED,
  PROPERTY_IDS.SHIELD_BASE,
  PROPERTY_IDS.ARMOR_BASE,
  PROPERTY_IDS.WEAPON_DAMAGE,
  PROPERTY_IDS.CRITICAL_RANGE_PLUS_1,
  PROPERTY_IDS.SHIELD_AMOUNT,
  PROPERTY_IDS.SHIELD_DAMAGE,
  // Ability requirements (restored from item.abilityRequirement, not property list)
  PROPERTY_IDS.ARMOR_STRENGTH_REQUIREMENT,
  PROPERTY_IDS.ARMOR_AGILITY_REQUIREMENT,
  PROPERTY_IDS.ARMOR_VITALITY_REQUIREMENT,
  PROPERTY_IDS.WEAPON_STRENGTH_REQUIREMENT,
  PROPERTY_IDS.WEAPON_AGILITY_REQUIREMENT,
  PROPERTY_IDS.WEAPON_VITALITY_REQUIREMENT,
  PROPERTY_IDS.WEAPON_ACUITY_REQUIREMENT,
  PROPERTY_IDS.WEAPON_INTELLIGENCE_REQUIREMENT,
  PROPERTY_IDS.WEAPON_CHARISMA_REQUIREMENT,
]);

// =============================================================================
// Helpers
// =============================================================================

/**
 * Check if a property is a general/built-in property.
 */
export function isGeneralProperty(prop: ItemPropertyPayload | ItemProperty): boolean {
  if (!prop) return false;
  if ('id' in prop && prop.id !== undefined && GENERAL_PROPERTY_IDS.has(prop.id as number)) {
    return true;
  }
  if ('name' in prop && prop.name && GENERAL_PROPERTY_NAMES.has(prop.name)) {
    return true;
  }
  return false;
}

/**
 * Check if a property is mechanic-only (handled by dedicated UI, not the "add property" list).
 * Use when loading saved items: only non-mechanic properties should go into the selectable list
 * to avoid duplicating them (they already appear in damage, DR, range, etc.).
 * Considers both the codex mechanic flag and a known set of mechanic property IDs (so loading
 * still works even if the codex has mechanic: false for e.g. Weapon Damage or Range).
 */
export function isMechanicProperty(
  prop:
    | ItemPropertyPayload
    | ItemProperty
    | { mechanic?: boolean | undefined; id?: number | string | undefined },
): boolean {
  if (!prop || typeof prop !== 'object') return false;
  if ((prop as ItemProperty).mechanic === true) return true;
  const id = (prop as ItemPropertyPayload).id ?? (prop as ItemProperty).id;
  if (id !== undefined && id !== null) {
    const numId = typeof id === 'string' ? parseInt(id, 10) : id;
    if (!Number.isNaN(numId) && MECHANIC_PROPERTY_IDS.has(numId)) return true;
  }
  return false;
}

/**
 * Filter saved item properties to only those that belong in the user-selectable list.
 * Excludes mechanic properties so they are not duplicated on load (mechanic state is
 * restored from dedicated fields: damage, damageReduction, rangeLevel, etc.).
 * Reuse this pattern in creators: when loading, restore "list" items from saved data
 * only for non-mechanic entries; mechanic entries are restored from their dedicated UI state.
 */
export function filterSavedItemPropertiesForList(
  savedProperties: Array<{
    id?: number | string | undefined;
    name?: string | undefined;
    op_1_lvl?: number | undefined;
  }>,
  propertiesDb: ItemProperty[],
): Array<{ property: ItemProperty; op_1_lvl: number }> {
  const result: Array<{ property: ItemProperty; op_1_lvl: number }> = [];
  for (const saved of savedProperties || []) {
    const match = findByIdOrName(propertiesDb, { id: saved.id, name: saved.name });
    if (match && !isMechanicProperty(match)) {
      result.push({
        property: match,
        op_1_lvl: saved.op_1_lvl ?? 0,
      });
    }
  }
  return result;
}

// =============================================================================
// Core Calculations
// =============================================================================

/**
 * Calculate currency cost and rarity from IP and currency totals.
 * IP selects the rarity band; currency (`c`) prices inside it; the result is
 * clamped to that band's `currencyMax` so it cannot spill into the next rarity
 * (GAME_RULES "Rarity & Currency").
 */
/**
 * Market currency before `Math.floor` (display / Rounded Down). Same band math as
 * `calculateCurrencyCostAndRarity`.
 */
export function analyzeItemMarketCurrency(
  totalCurrency: number,
  totalIP: number,
): RarityResult & { currencyRaw: number } {
  const ip = Math.max(0, totalIP);
  const c = Math.max(0, totalCurrency);
  let rarity = 'Common';
  let currencyRaw = 0;

  for (const br of RARITY_BRACKETS) {
    if (ip >= br.ipLow && ip <= br.ipHigh) {
      rarity = br.name;
      currencyRaw = br.low * (1 + 0.125 * c);
      break;
    }
  }

  const bracket = RARITY_BRACKETS.find((b) => b.name === rarity);
  if (bracket) {
    currencyRaw = Math.max(currencyRaw, bracket.low);
    if (Number.isFinite(bracket.currencyMax)) {
      currencyRaw = Math.min(currencyRaw, bracket.currencyMax);
    }
  }

  return { currencyRaw, currencyCost: Math.floor(currencyRaw), rarity };
}

export function calculateCurrencyCostAndRarity(
  totalCurrency: number,
  totalIP: number,
): RarityResult {
  const { currencyCost, rarity } = analyzeItemMarketCurrency(totalCurrency, totalIP);
  return { currencyCost, rarity };
}

// Legacy alias
/** Normalize API / UI property refs (string name or object with optional id, name, op_1_lvl) for lookups. */
function normalizeItemPropertyRef(ref: unknown): ItemPropertyPayload {
  if (typeof ref === 'string') return { name: ref };
  if (!ref || typeof ref !== 'object') return {};
  const o = ref as Record<string, unknown>;
  let id: number | undefined;
  const idRaw = o.id;
  if (typeof idRaw === 'number' && !Number.isNaN(idRaw)) id = idRaw;
  else if (typeof idRaw === 'string') {
    const n = parseInt(idRaw, 10);
    if (!Number.isNaN(n)) id = n;
  }
  const opRaw = o.op_1_lvl;
  const op_1_lvl =
    typeof opRaw === 'number' && !Number.isNaN(opRaw)
      ? opRaw
      : typeof opRaw === 'string'
        ? (() => {
            const n = parseInt(opRaw, 10);
            return Number.isNaN(n) ? 0 : n;
          })()
        : 0;
  return {
    id,
    name: typeof o.name === 'string' ? o.name : undefined,
    op_1_lvl,
  };
}

/** Resolve codex row for a saved property reference (id, name, or string name). Case-insensitive name fallback. */
export function resolveItemPropertyCodexRow(
  ref: unknown,
  propertiesData: readonly ItemPropertyTpRow[],
): ItemPropertyTpRow | undefined {
  const payload = normalizeItemPropertyRef(ref);
  const rows = [...propertiesData];
  let data = findByIdOrName(rows, payload);
  if (!data && payload.name) {
    const n = String(payload.name).toLowerCase();
    data = rows.find((p) => String(p.name ?? '').toLowerCase() === n);
  }
  return data;
}

/**
 * Training points for one property instance: same whole-option round-up as power/technique
 * parts (`computePartTrainingPoints`). Used for chips and `calculateItemCosts` per property.
 */
export function trainingPointsForItemPropertyRef(
  ref: unknown,
  propertiesData: readonly ItemPropertyTpRow[],
): number {
  const payload = normalizeItemPropertyRef(ref);
  const data = resolveItemPropertyCodexRow(payload, propertiesData);
  if (!data) return 0;
  return computePartTrainingPoints(
    {
      id: data.id ?? data.name ?? '',
      name: String(data.name ?? ''),
      base_tp: data.base_tp ?? 0,
      op_1_tp: data.op_1_tp,
    },
    { op_1_lvl: payload.op_1_lvl ?? 0 },
  );
}

/**
 * Calculate total IP, TP, and Currency from properties.
 */
export function calculateItemCosts(
  properties: ItemPropertyPayload[],
  propertiesData: readonly ItemPropertyTpRow[],
): ItemCostResult {
  let totalIP = 0;
  let totalTP = 0;
  let totalCurrency = 0;

  (properties || []).forEach((ref) => {
    const data = resolveItemPropertyCodexRow(ref, propertiesData);
    if (!data) return;

    const payload = normalizeItemPropertyRef(ref);
    const lvl = payload.op_1_lvl || 0;

    const baseIP = data.base_ip || 0;
    const op1IP = data.op_1_ip || 0;
    const baseC = data.base_c || 0;
    const op1C = data.op_1_c || 0;

    totalIP += baseIP + op1IP * lvl;
    totalTP += trainingPointsForItemPropertyRef(ref, propertiesData);
    totalCurrency += baseC + op1C * lvl;
  });

  return { totalIP, totalTP, totalCurrency };
}

/**
 * Market Currency + rarity for armament chips/columns (GAME_RULES).
 * Display `currencyCost` — never `totalCurrency` (property C sum / multiplier).
 *
 * Uses resolved properties when the Codex DB can match them; otherwise stored C+IP
 * sums. Does not apply the Common floor when there is no cost signal (empty DB and
 * no stored sums) so loading sheets do not flash Currency 25.
 */
export function resolveItemMarketPricing(
  properties: readonly unknown[] | null | undefined,
  propertiesData: readonly ItemPropertyTpRow[] = [],
  storedSums?: ItemStoredCostSums | null,
): ItemMarketPricing {
  const props = (properties ?? []) as ItemPropertyPayload[];
  const fromProps = calculateItemCosts(props, propertiesData);
  const resolvedFromProperties = props.some((p) =>
    Boolean(resolveItemPropertyCodexRow(p, propertiesData)),
  );
  const dbReady = propertiesData.length > 0;
  const hasStoredCurrency = storedSums?.totalCurrency != null;
  const hasStoredIp = storedSums?.totalIP != null;
  const priced = resolvedFromProperties || dbReady || hasStoredCurrency || hasStoredIp;

  const costs: ItemCostResult =
    resolvedFromProperties || dbReady || !storedSums
      ? fromProps
      : {
          totalCurrency: Number(storedSums.totalCurrency) || 0,
          totalIP: Number(storedSums.totalIP) || 0,
          totalTP: storedSums.totalTP != null ? Number(storedSums.totalTP) || 0 : fromProps.totalTP,
        };

  if (!priced) {
    return {
      ...costs,
      currencyCost: 0,
      rarity: '',
      resolvedFromProperties,
    };
  }

  const { currencyCost, rarity } = calculateCurrencyCostAndRarity(
    costs.totalCurrency,
    costs.totalIP,
  );
  return { ...costs, currencyCost, rarity, resolvedFromProperties };
}

type WeaponRangeConfig = {
  type: WeaponRangeType;
  /** 0 when melee; otherwise a ladder value. */
  spaces: number;
};

const WEAPON_RANGE_PROPERTY_NAMES: Record<Exclude<WeaponRangeType, 'melee'>, string[]> = {
  thrown: ['thrown'],
  reach: ['reach'],
  ranged: ['range'],
};

function buildSpaceLadder(base: number, step: number, max: number): number[] {
  const out: number[] = [];
  for (let n = base; n <= max; n += step) out.push(n);
  return out;
}

/** Closed space lists for Reach / Ranged / Thrown (TASK-919). */
export function weaponRangeSpaceLadder(type: Exclude<WeaponRangeType, 'melee'>): number[] {
  const c = ITEM_PROPERTY_CONSTANTS;
  if (type === 'ranged') {
    return buildSpaceLadder(c.RANGE_BASE_SPACES, c.RANGE_SPACES_PER_LEVEL, c.RANGE_MAX_SPACES);
  }
  if (type === 'thrown') {
    return buildSpaceLadder(c.THROWN_BASE_SPACES, c.THROWN_SPACES_PER_LEVEL, c.THROWN_MAX_SPACES);
  }
  return buildSpaceLadder(c.REACH_BASE_SPACES, c.REACH_SPACES_PER_LEVEL, c.REACH_MAX_SPACES);
}

export function formatWeaponRangeConfig(config: WeaponRangeConfig): string {
  if (config.type === 'melee' || config.spaces <= 0) return 'Melee';
  const n = config.spaces;
  return `${n} ${n === 1 ? 'space' : 'spaces'}`;
}

function findWeaponRangeProperty(
  properties: ItemPropertyPayload[],
  id: number,
  names: string[],
): ItemPropertyPayload | undefined {
  return (properties || []).find((p) => {
    if (p.id === id) return true;
    const n = (p.name ?? '').trim().toLowerCase();
    return names.includes(n);
  });
}

function weaponRangeSpacesFromOpLevel(
  type: Exclude<WeaponRangeType, 'melee'>,
  opLevel: number | null | undefined,
): number {
  const ladder = weaponRangeSpaceLadder(type);
  const lvl = Math.max(0, Math.floor(Number(opLevel) || 0));
  return ladder[Math.min(lvl, ladder.length - 1)] ?? ladder[0] ?? 0;
}

export function weaponRangeOpLevelFromSpaces(
  type: Exclude<WeaponRangeType, 'melee'>,
  spaces: number,
): number {
  const ladder = weaponRangeSpaceLadder(type);
  const exact = ladder.indexOf(spaces);
  if (exact >= 0) return exact;
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < ladder.length; i++) {
    const d = Math.abs((ladder[i] ?? 0) - spaces);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

export function snapWeaponRangeSpaces(type: WeaponRangeType, spaces: number): number {
  if (type === 'melee') return 0;
  return weaponRangeSpacesFromOpLevel(type, weaponRangeOpLevelFromSpaces(type, spaces));
}

/** Legacy document `rangeLevel` (1 = 8 spaces). 0 for melee / reach / thrown. */
export function weaponRangeLegacyLevel(config: WeaponRangeConfig): number {
  if (config.type !== 'ranged' || config.spaces <= 0) return 0;
  return weaponRangeOpLevelFromSpaces('ranged', config.spaces) + 1;
}

/**
 * Restore creator/display range from saved properties.
 * Priority: Thrown → Reach → Range. Legacy Range-only `rangeLevel` is last.
 */
export function deriveWeaponRangeConfig(
  properties: ItemPropertyPayload[] | null | undefined,
  legacyRangeLevel?: number | null,
): WeaponRangeConfig {
  const props = properties ?? [];
  const thrown = findWeaponRangeProperty(
    props,
    PROPERTY_IDS.THROWN,
    WEAPON_RANGE_PROPERTY_NAMES.thrown,
  );
  if (thrown) {
    return {
      type: 'thrown',
      spaces: weaponRangeSpacesFromOpLevel('thrown', thrown.op_1_lvl),
    };
  }
  const reach = findWeaponRangeProperty(
    props,
    PROPERTY_IDS.REACH,
    WEAPON_RANGE_PROPERTY_NAMES.reach,
  );
  if (reach) {
    return {
      type: 'reach',
      spaces: weaponRangeSpacesFromOpLevel('reach', reach.op_1_lvl),
    };
  }
  const range = findWeaponRangeProperty(
    props,
    PROPERTY_IDS.RANGE,
    WEAPON_RANGE_PROPERTY_NAMES.ranged,
  );
  if (range) {
    return {
      type: 'ranged',
      spaces: weaponRangeSpacesFromOpLevel('ranged', range.op_1_lvl),
    };
  }
  const legacy = Number(legacyRangeLevel) || 0;
  if (legacy > 0) {
    return { type: 'ranged', spaces: weaponRangeSpacesFromOpLevel('ranged', legacy - 1) };
  }
  return { type: 'melee', spaces: 0 };
}

/**
 * Format range from properties (Thrown / Reach / Range ladders).
 */
export function formatRange(properties: ItemPropertyPayload[]): string {
  return formatWeaponRangeConfig(deriveWeaponRangeConfig(properties));
}

/**
 * Display SoT for weapon/shield range (TASK-701).
 * Prefer `formatRange(properties)` when properties are present; fall back to stored
 * range only when properties are absent. Never surface raw op_1_lvl integers or `"0"`.
 */
export function resolveWeaponRangeDisplay(
  storedRange: string | number | null | undefined,
  properties?: ItemPropertyPayload[] | null,
): string {
  const props = properties ?? [];
  if (props.length > 0) {
    return formatRange(props);
  }

  const normalized = normalizeRangeDisplay(storedRange);
  if (!normalized || normalized === '0' || normalized === '-') {
    return 'Melee';
  }
  if (/^melee$/i.test(normalized)) {
    return 'Melee';
  }
  // Corrupt stored values: bare integers are op_1_lvl, not display spaces.
  if (/^\d+$/.test(normalized)) {
    return 'Melee';
  }
  return normalized;
}

/** Resolved + compact weapon range for dense cells (TASK-701). */
export function formatWeaponRangeDisplayCompact(
  storedRange: string | number | null | undefined,
  properties?: ItemPropertyPayload[] | null,
): string {
  return compactResolvedWeaponRange(resolveWeaponRangeDisplay(storedRange, properties));
}

/**
 * Derive Damage Reduction from properties.
 */
export function deriveDamageReductionFromProperties(properties: ItemPropertyPayload[]): number {
  const drProp = (properties || []).find((p) => {
    if (p.id === PROPERTY_IDS.DAMAGE_REDUCTION) return true;
    return p.name === 'Damage Reduction';
  });
  if (!drProp) return 0;
  return 1 + (drProp.op_1_lvl || 0);
}

/** Derive Agility Reduction from properties (1 + op_1_lvl; matches item creator storage). */
export function deriveAgilityReductionFromProperties(properties: ItemPropertyPayload[]): number {
  const arProp = (properties || []).find((p) => {
    if (p.id === PROPERTY_IDS.AGILITY_REDUCTION) return true;
    return p.name === 'Agility Reduction';
  });
  if (!arProp) return 0;
  return 1 + (arProp.op_1_lvl || 0);
}

function isCriticalRangePlus1Property(p: ItemPropertyPayload): boolean {
  if (p.id === PROPERTY_IDS.CRITICAL_RANGE_PLUS_1) return true;
  const name = (p.name ?? '').trim().toLowerCase();
  return name === 'critical range +1' || name === 'critical range increase';
}

/**
 * Derive Critical Range +1 levels from properties (1 + op_1_lvl per matching property).
 */
export function deriveCriticalRangeIncreaseFromProperties(
  properties: ItemPropertyPayload[],
): number {
  const critProp = (properties || []).find(isCriticalRangePlus1Property);
  if (!critProp) return 0;
  return 1 + (critProp.op_1_lvl || 0);
}

/** Dice sizes for shield amount display (level % 3 → d4, d6, d8) */
const SHIELD_DICE_SIZES = [4, 6, 8] as const;

/**
 * Library display for Shield Amount / Shield Damage.
 * Level 0 = 1d4, 1 = 1d6, 2 = 1d8, 3 = 2d4.
 */
function shieldDiceFromOptionLevel(level: number): { amount: number; size: number } {
  const safe = Math.max(0, Math.floor(level));
  return {
    amount: Math.floor(safe / 3) + 1,
    size: SHIELD_DICE_SIZES[safe % 3] ?? 4,
  };
}

/**
 * Derive shield block amount (e.g. "1d4") from Shield Amount property.
 * Display only. Creator save still prices dice with ((amount * size) - 4) / 2.
 */
export function deriveShieldAmountFromProperties(properties: ItemPropertyPayload[]): string {
  const prop = (properties || []).find((p) => {
    if (p.id === PROPERTY_IDS.SHIELD_AMOUNT) return true;
    return p.name === 'Shield Amount';
  });
  if (!prop) return '-';
  const { amount, size } = shieldDiceFromOptionLevel(prop.op_1_lvl ?? 0);
  return `${amount}d${size}`;
}

/**
 * Derive shield damage dice (e.g. "1d4 Bludgeoning") from Shield Damage property, if present.
 * Property level reverses onto the 1d4/1d6/1d8 ladder. Use this only when no shieldDamage scalar was saved.
 */
export function deriveShieldDamageFromProperties(properties: ItemPropertyPayload[]): string | null {
  const prop = (properties || []).find((p) => {
    if (p.id === PROPERTY_IDS.SHIELD_DAMAGE) return true;
    return p.name === 'Shield Damage';
  });
  if (!prop || (prop.op_1_lvl ?? 0) <= 0) return null;
  const { amount, size } = shieldDiceFromOptionLevel(prop.op_1_lvl ?? 0);
  return `${amount}d${size} Bludgeoning`;
}

/**
 * Shield block amount for display (sheet, library, archetype quick table).
 * Saved `shieldDR` wins; otherwise derive from Shield Amount property.
 */
export function resolveShieldBlockDisplay(input: {
  shieldDR?:
    | { amount?: number | null | undefined; size?: number | null | undefined }
    | null
    | undefined;
  properties?: ItemPropertyPayload[] | null | undefined;
}): string {
  const amount = Number(input.shieldDR?.amount);
  const size = Number(input.shieldDR?.size);
  if (Number.isInteger(amount) && Number.isInteger(size) && amount >= 1 && size >= 1) {
    return `${amount}d${size}`;
  }
  return deriveShieldAmountFromProperties(input.properties ?? []);
}

/**
 * Library and Load damage cells.
 * While shield damage is on, and when the on/off flag was never saved, a stored
 * shieldDamage die wins over the property ladder.
 * hasShieldDamage false means damage is off. The save writes null for the die,
 * and a null update leaves the old die in the column, so that stored die is ignored.
 */
export function resolveShieldDamageDisplay(input: {
  shieldDamage?: unknown;
  hasShieldDamage?: boolean | null | undefined;
  properties?: ItemPropertyPayload[] | null | undefined;
  damage?: unknown;
}): string | null {
  if (input.hasShieldDamage === false) {
    return null;
  }
  if (input.shieldDamage != null) {
    const raw = input.shieldDamage;
    const stored = formatDamageDisplay(
      typeof raw === 'object' && !Array.isArray(raw)
        ? {
            ...(raw as Record<string, unknown>),
            type: (raw as { type?: unknown }).type || 'bludgeoning',
          }
        : raw,
    );
    if (stored) return stored;
  }
  return (
    deriveShieldDamageFromProperties(input.properties ?? []) ??
    (input.damage != null ? formatDamageDisplay(input.damage) || null : null)
  );
}

/**
 * Extract proficiencies (TP sources) from properties.
 */
function extractProficiencies(
  properties: ItemPropertyPayload[],
  propertiesData: ItemProperty[],
): ProficiencyInfo[] {
  const profs: ProficiencyInfo[] = [];

  (properties || []).forEach((ref) => {
    const data = findByIdOrName(propertiesData, ref);
    if (!data) return;

    const lvl = ref.op_1_lvl || 0;
    const totalTP = trainingPointsForItemPropertyRef(ref, propertiesData);

    if (totalTP > 0) {
      profs.push({
        id: data.id || 0,
        name: data.name || '',
        level: lvl,
        baseTP: data.base_tp || 0,
        totalTP,
        description: data.description || '',
      });
    }
  });

  return profs;
}

/**
 * Build full display data from a saved item document.
 */
export function deriveItemDisplay(
  item: ItemDocument,
  propertiesData: ItemProperty[],
): ItemDisplayData {
  const properties = item.properties || [];
  const pricing = resolveItemMarketPricing(properties, propertiesData);
  const damageStr = formatDamageDisplay(item.damage);
  const rangeStr = resolveWeaponRangeDisplay(undefined, properties);
  const dr = deriveDamageReductionFromProperties(properties);
  const profs = extractProficiencies(properties, propertiesData);

  return {
    name: item.name || '',
    armamentType: item.armamentType || 'Weapon',
    description: item.description || '',
    rarity: pricing.rarity,
    currencyCost: pricing.currencyCost,
    goldCost: pricing.currencyCost, // Legacy alias
    totalIP: pricing.totalIP,
    totalTP: pricing.totalTP,
    totalCurrency: pricing.totalCurrency,
    range: rangeStr,
    damage: damageStr,
    damageReduction: dr,
    proficiencies: profs,
  };
}
