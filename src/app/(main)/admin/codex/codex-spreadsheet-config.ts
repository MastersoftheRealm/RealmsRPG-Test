/**
 * Codex Spreadsheet — tab/column config (TASK-617)
 */

import type { CodexCollection } from '@/lib/codex/collections';
import { codexCollectionToPayloadKey } from '@/lib/codex/collection-to-payload-key';
import { parseArchetypePathData, serializeLevel1LoadoutsField } from '@/rules/archetype-path';

export type CodexSpreadsheetTabId =
  | 'feats'
  | 'skills'
  | 'species'
  | 'traits'
  | 'parts'
  | 'properties'
  | 'equipment'
  | 'archetypes'
  | 'creature_feats';

const TAB_COLLECTIONS: Record<CodexSpreadsheetTabId, CodexCollection> = {
  feats: 'codex_feats',
  skills: 'codex_skills',
  species: 'codex_species',
  traits: 'codex_traits',
  parts: 'codex_parts',
  properties: 'codex_properties',
  equipment: 'codex_equipment',
  archetypes: 'codex_archetypes',
  creature_feats: 'codex_creature_feats',
};

export const TAB_CONFIG: Record<
  CodexSpreadsheetTabId,
  {
    apiKey:
      | 'feats'
      | 'skills'
      | 'species'
      | 'traits'
      | 'parts'
      | 'itemProperties'
      | 'equipment'
      | 'archetypes'
      | 'creatureFeats';
    collection: CodexCollection;
  }
> = Object.fromEntries(
  Object.entries(TAB_COLLECTIONS).map(([tabId, collection]) => [
    tabId,
    {
      collection,
      apiKey: codexCollectionToPayloadKey(collection),
    },
  ]),
) as Record<
  CodexSpreadsheetTabId,
  {
    apiKey:
      | 'feats'
      | 'skills'
      | 'species'
      | 'traits'
      | 'parts'
      | 'itemProperties'
      | 'equipment'
      | 'archetypes'
      | 'creatureFeats';
    collection: CodexCollection;
  }
>;

/** Preferred column order: id, name, description first, then known short/narrow columns, then rest alphabetically. */
const PREFERRED_ORDER_AFTER_DESC = [
  'flaw',
  'characteristic',
  'option_trait_ids',
  'rec_period',
  'uses_per_rec',
  'uses_per_rec_per_tier',
  'category',
  'source',
  'type',
  'size',
  'speed',
  'skill_req',
  'skill_req_val',
  'ability_req',
  'abil_req_val',
  'char_feat',
  'state_feat',
  'tags',
  'lvl_req',
  'mechanic',
  'base_skill_id',
  'base_skill_id_alt',
  'sizes',
  'skills',
  'species_traits',
  'ancestry_traits',
  'characteristics',
  'flaws',
  'languages',
  'ave_height',
  'ave_weight',
  'adulthood_lifespan',
];

function orderColumns(keys: string[]): string[] {
  const hasId = keys.includes('id');
  const hasName = keys.includes('name');
  const hasDesc = keys.includes('description');
  const rest = keys.filter((k) => k !== 'id' && k !== 'name' && k !== 'description');
  const ordered: string[] = [];
  if (hasId) ordered.push('id');
  if (hasName) ordered.push('name');
  if (hasDesc) ordered.push('description');
  const afterSet = new Set(PREFERRED_ORDER_AFTER_DESC);
  const preferred = PREFERRED_ORDER_AFTER_DESC.filter((k) => rest.includes(k));
  const remaining = rest.filter((k) => !afterSet.has(k)).sort();
  return [...ordered, ...preferred, ...remaining];
}

/** Known numeric columns (spreadsheet uses number input). */
export const NUMERIC_COLUMNS = new Set([
  'lvl_req',
  'uses_per_rec',
  'uses_per_rec_per_tier',
  'feat_lvl',
  'pow_abil_req',
  'mart_abil_req',
  'pow_prof_req',
  'mart_prof_req',
  'speed_req',
  'abil_req_val',
  'skill_req_val',
  'base_en',
  'base_tp',
  'op_1_en',
  'op_1_tp',
  'op_2_en',
  'op_2_tp',
  'op_3_en',
  'op_3_tp',
  'base_ip',
  'base_c',
  'op_1_ip',
  'op_1_tp',
  'op_1_c',
  'currency',
  'feat_points',
  'ave_height',
  'ave_weight',
  'adulthood_lifespan',
]);

/**
 * Never editable in the grid and never touched by find/replace: an edited id retargets the
 * save at a different entity, overwriting it with this row's content.
 */
export const READONLY_COLUMNS = new Set(['id']);

/** Carried on the row for the optimistic lock, not shown as a column. */
export const HIDDEN_COLUMNS = new Set(['updated_at', '_draft']);

/**
 * Display copies and composites. They are not the columns list mode writes, so an edit
 * here used to vanish on reload (points vs feat_points, gold_cost vs currency, path_data).
 */
const DERIVED_COLUMNS: Record<CodexSpreadsheetTabId, ReadonlySet<string>> = {
  feats: new Set(),
  skills: new Set(),
  species: new Set(['size', 'speed', 'traits']),
  traits: new Set(['species']),
  parts: new Set(),
  properties: new Set(['tp_cost', 'gold_cost']),
  equipment: new Set(['type', 'gold_cost', 'properties']),
  archetypes: new Set(['path_data']),
  creature_feats: new Set(['points', 'prereqs']),
};

export function visibleSpreadsheetColumns(tab: CodexSpreadsheetTabId, keys: string[]): string[] {
  const derived = DERIVED_COLUMNS[tab];
  return orderColumns(keys.filter((key) => !HIDDEN_COLUMNS.has(key) && !derived.has(key)));
}

/** Copy nested archetype fields onto the row so spreadsheet edits hit the columns list mode writes. */
export function spreadsheetSourceRow(
  tab: CodexSpreadsheetTabId,
  data: Record<string, unknown>,
): Record<string, unknown> {
  if (tab !== 'archetypes') return data;
  const level1 = parseArchetypePathData(data.path_data)?.level1;
  if (!level1) return data;
  return {
    ...data,
    level1_recommend_unarmed_prowess: level1.recommendUnarmedProwess === true,
    level1_recommended_abilities: level1.recommended_abilities ?? null,
    level1_loadouts: serializeLevel1LoadoutsField({
      armorStep: level1.armorStep,
      sharedEquipment: level1.sharedEquipment,
    }),
  };
}

/** Columns find/replace is allowed to rewrite. */
export function searchableColumns(columns: string[]): string[] {
  return columns.filter((col) => !READONLY_COLUMNS.has(col));
}

/** Row payload for spreadsheet Save all — omits id, hidden, and derived display columns. */
export function spreadsheetPersistPayload(
  tab: CodexSpreadsheetTabId,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const derived = DERIVED_COLUMNS[tab];
  return Object.fromEntries(
    Object.entries(row)
      .filter(([key]) => key !== 'id' && !HIDDEN_COLUMNS.has(key) && !derived.has(key))
      .map(([key, value]) => [key, value === undefined ? null : value]),
  );
}

/** Known boolean columns (spreadsheet uses checkbox). */
export const BOOLEAN_COLUMNS = new Set([
  'flaw',
  'characteristic',
  'char_feat',
  'state_feat',
  'percentage',
  'duration',
  'mechanic',
  'is_starter',
  'level1_recommend_unarmed_prowess',
]);

/** Column width in px: narrow for id/boolean/short fields, wider for description. */
export function getColumnWidth(colKey: string, sampleValue: unknown): number {
  if (colKey === 'id') return 90;
  if (colKey === 'name') return 120;
  if (colKey === 'description') return 320;
  if (typeof sampleValue === 'boolean') return 56;
  const narrowKeys = [
    'rec_period',
    'uses_per_rec',
    'uses_per_rec_per_tier',
    'lvl_req',
    'speed',
    'flaw',
    'characteristic',
    'char_feat',
    'state_feat',
    'base_skill_id',
    'base_skill_id_alt',
  ];
  if (narrowKeys.includes(colKey)) return 72;
  if (colKey === 'category' || colKey === 'type' || colKey === 'size') return 88;
  return 140;
}

export const ACTIONS_COL_WIDTH = 112;
