/**
 * Server-only RM-09 release workspace helpers.
 * Public pages must never call these RPCs.
 */

import { asDbJson, type TypedSupabaseClient } from '@/lib/supabase/database';
import { createServiceRoleClient } from '@/lib/supabase/server';

const RULES_RELEASE_TABLES = [
  'core_rules',
  'codex_archetypes',
  'codex_archetype_levels',
  'codex_creature_feats',
  'codex_equipment',
  'codex_feats',
  'codex_parts',
  'codex_properties',
  'codex_skills',
  'codex_species',
  'codex_traits',
  'official_powers',
  'official_techniques',
  'official_empowered_techniques',
  'official_items',
  'official_enhanced_items',
  'official_creatures',
] as const;

type RulesReleaseTable = (typeof RULES_RELEASE_TABLES)[number];

const RULE_TABLE_COLUMNS: Record<RulesReleaseTable, readonly string[]> = {
  core_rules: ['data', 'id', 'updated_at'],
  codex_archetypes: [
    'archetype_ability',
    'description',
    'id',
    'level1_armaments',
    'level1_equipment',
    'level1_feats',
    'level1_guidance_groups',
    'level1_innate_powers',
    'level1_loadouts',
    'level1_notes',
    'level1_powers',
    'level1_recommend_unarmed_prowess',
    'level1_recommended_abilities',
    'level1_remove_armaments',
    'level1_remove_feats',
    'level1_remove_powers',
    'level1_remove_techniques',
    'level1_skills',
    'level1_techniques',
    'martial_prof_level5',
    'martial_prof_start',
    'name',
    'path_data',
    'power_prof_level5',
    'power_prof_start',
    'secondary_ability',
    'source',
    'sources',
    'type',
    'updated_at',
  ],
  codex_archetype_levels: [
    'archetype_id',
    'armaments',
    'created_at',
    'equipment',
    'feats',
    'id',
    'level',
    'notes',
    'powers',
    'remove_armaments',
    'remove_feats',
    'remove_powers',
    'remove_techniques',
    'skills',
    'techniques',
    'updated_at',
  ],
  codex_creature_feats: [
    'base_feat_id',
    'category',
    'description',
    'feat_lvl',
    'feat_points',
    'id',
    'lvl_req',
    'mechanic',
    'name',
    'source',
    'sources',
    'updated_at',
  ],
  codex_equipment: [
    'category',
    'currency',
    'description',
    'id',
    'image_id',
    'image_url',
    'name',
    'rarity',
    'source',
    'sources',
    'updated_at',
  ],
  codex_feats: [
    'abil_req_val',
    'ability',
    'ability_req',
    'base_feat_id',
    'category',
    'char_feat',
    'description',
    'feat_cat_req',
    'feat_lvl',
    'id',
    'lvl_req',
    'mart_abil_req',
    'mart_prof_req',
    'name',
    'pow_abil_req',
    'pow_prof_req',
    'rec_period',
    'req_desc',
    'skill_req',
    'skill_req_val',
    'source',
    'sources',
    'speed_req',
    'state_feat',
    'tags',
    'updated_at',
    'uses_per_rec',
  ],
  codex_parts: [
    'base_en',
    'base_tp',
    'category',
    'defense',
    'description',
    'duration',
    'id',
    'mechanic',
    'name',
    'op_1_desc',
    'op_1_en',
    'op_1_tp',
    'op_2_desc',
    'op_2_en',
    'op_2_tp',
    'op_3_desc',
    'op_3_en',
    'op_3_tp',
    'percentage',
    'source',
    'sources',
    'type',
    'updated_at',
  ],
  codex_properties: [
    'base_c',
    'base_ip',
    'base_tp',
    'description',
    'id',
    'mechanic',
    'name',
    'op_1_c',
    'op_1_desc',
    'op_1_ip',
    'op_1_tp',
    'source',
    'sources',
    'type',
    'updated_at',
  ],
  codex_skills: [
    'ability',
    'base_skill',
    'craft_failure_desc',
    'craft_success_desc',
    'description',
    'ds_calc',
    'failure_desc',
    'id',
    'name',
    'source',
    'sources',
    'success_desc',
    'updated_at',
  ],
  codex_species: [
    'adulthood_lifespan',
    'ancestry_traits',
    'ave_hgt_cm',
    'ave_wgt_kg',
    'catalog_listing',
    'characteristics',
    'description',
    'flaws',
    'id',
    'image_id',
    'image_url',
    'is_starter',
    'languages',
    'name',
    'sizes',
    'skills',
    'source',
    'sources',
    'species_traits',
    'type',
    'updated_at',
  ],
  codex_traits: [
    'characteristic',
    'description',
    'flaw',
    'id',
    'name',
    'option_trait_ids',
    'rec_period',
    'source',
    'sources',
    'updated_at',
    'uses_per_rec',
  ],
  official_powers: [
    'action_type',
    'area_level',
    'area_type',
    'catalog_listing',
    'created_at',
    'damage',
    'description',
    'duration_type',
    'duration_value',
    'id',
    'image_id',
    'image_url',
    'innate',
    'is_reaction',
    'name',
    'payload',
    'range_steps',
    'rules_version',
    'updated_at',
  ],
  official_techniques: [
    'action_type',
    'catalog_listing',
    'created_at',
    'damage',
    'description',
    'duration_type',
    'duration_value',
    'id',
    'image_id',
    'image_url',
    'name',
    'payload',
    'range_steps',
    'rules_version',
    'updated_at',
  ],
  official_empowered_techniques: [
    'action_type',
    'catalog_listing',
    'created_at',
    'damage',
    'description',
    'duration_type',
    'duration_value',
    'id',
    'image_id',
    'image_url',
    'name',
    'payload',
    'range_steps',
    'rules_version',
    'updated_at',
  ],
  official_items: [
    'ability_requirement',
    'agility_reduction',
    'armor_value',
    'catalog_listing',
    'costs',
    'created_at',
    'critical_range_increase',
    'damage',
    'damage_reduction',
    'description',
    'id',
    'image_id',
    'image_url',
    'is_two_handed',
    'name',
    'payload',
    'properties',
    'range_steps',
    'rarity',
    'rules_version',
    'shield_damage',
    'shield_dr',
    'type',
    'updated_at',
  ],
  official_enhanced_items: [
    'base_item_description',
    'base_item_id',
    'base_item_name',
    'base_item_source',
    'catalog_listing',
    'created_at',
    'currency_cost',
    'description',
    'id',
    'name',
    'payload',
    'power_id',
    'power_name',
    'power_source',
    'rarity',
    'rules_version',
    'updated_at',
    'uses_count',
    'uses_type',
  ],
  official_creatures: [
    'catalog_listing',
    'created_at',
    'description',
    'energy_points',
    'hit_points',
    'id',
    'image_id',
    'image_url',
    'level',
    'name',
    'payload',
    'rules_version',
    'size',
    'type',
    'updated_at',
  ],
};

const DIRECT_EDIT_KEYS = new Set([
  'image_id',
  'image_url',
  'catalog_listing',
  'source',
  'sources',
  'updated_at',
  'updatedAt',
  'expectedUpdatedAt',
]);

type DraftMeta = { op: string; revision: number };

type AdminRowsResult = {
  draftVersion: string | null;
  rows: Record<string, unknown>[];
};

export type RulesReleaseChange = {
  release_version: string;
  table_name: string;
  row_key: string;
  op: string;
  revision: number;
  proposed_row: Record<string, unknown> | null;
  base_row: Record<string, unknown> | null;
};

export type RulesReleaseEvent = {
  id: number;
  release_version: string;
  event: string;
  actor: string | null;
  at: string;
  detail: Record<string, unknown> | null;
};

export type RulesReleaseRecord = Record<string, unknown> & {
  version: string;
  status: string;
  review_state?: string;
  change_count?: number;
};

export type RulesReleaseWorkspace = {
  active_version: string;
  open_draft_version: string | null;
  selected_version: string | null;
  releases: RulesReleaseRecord[];
  changes: RulesReleaseChange[];
  events: RulesReleaseEvent[];
};

function serviceClient(): TypedSupabaseClient {
  return createServiceRoleClient();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function isRulesReleaseTable(value: string): value is RulesReleaseTable {
  return (RULES_RELEASE_TABLES as readonly string[]).includes(value);
}

export function draftMetaFromRow(
  row: Record<string, unknown> | null | undefined,
): DraftMeta | null {
  const draft = asRecord(row?._draft);
  if (!draft) return null;
  const revision = typeof draft.revision === 'number' ? draft.revision : Number(draft.revision);
  if (!Number.isFinite(revision)) return null;
  return { op: String(draft.op ?? ''), revision };
}

function rowKeyForTable(table: string, row: Record<string, unknown>): string {
  if (table === 'codex_archetype_levels') {
    return `${String(row.archetype_id ?? '')}:${String(row.level ?? '')}`;
  }
  return String(row.id ?? '');
}

export function isMetadataOnlyPatch(patch: Record<string, unknown>): boolean {
  const keys = Object.keys(patch).filter((key) => patch[key] !== undefined);
  if (keys.length === 0) return false;
  return keys.every((key) => DIRECT_EDIT_KEYS.has(key));
}

export function completeRuleRow(
  table: RulesReleaseTable,
  partial: Record<string, unknown>,
  base?: Record<string, unknown> | null,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const now = new Date().toISOString();
  for (const column of RULE_TABLE_COLUMNS[table]) {
    if (Object.prototype.hasOwnProperty.call(partial, column)) {
      out[column] = partial[column] ?? null;
    } else if (base && Object.prototype.hasOwnProperty.call(base, column)) {
      out[column] = base[column] ?? null;
    } else if (!base && column === 'catalog_listing') {
      out[column] = 'listed';
    } else if (!base && (column === 'created_at' || column === 'updated_at')) {
      out[column] = now;
    } else if (!base && column === 'rules_version') {
      out[column] = 'soc-v1';
    } else if (!base && column === 'payload') {
      out[column] = {};
    } else {
      out[column] = null;
    }
  }
  return out;
}

function throwRpc(error: { code?: string; message: string } | null, fallback: string): void {
  if (!error) return;
  const err = new Error(error.message || fallback) as Error & { code?: string };
  if (error.code) err.code = error.code;
  throw err;
}

export async function fetchRulesReleaseAdminRows(
  actorId: string,
  table: RulesReleaseTable,
  client: TypedSupabaseClient = serviceClient(),
): Promise<AdminRowsResult> {
  const { data, error } = await client.rpc('rules_release_admin_rows', {
    p_actor: actorId,
    p_table: table,
  });
  throwRpc(error, 'Failed to load draft rows');
  const payload = asRecord(data);
  const rows = Array.isArray(payload?.rows)
    ? (payload?.rows as unknown[]).map((row) => asRecord(row) ?? {})
    : [];
  return {
    draftVersion: typeof payload?.draft_version === 'string' ? payload.draft_version : null,
    rows,
  };
}

export async function fetchRulesReleaseWorkspace(
  actorId: string,
  version?: string | null,
  client: TypedSupabaseClient = serviceClient(),
): Promise<RulesReleaseWorkspace> {
  const { data, error } = await client.rpc('rules_release_workspace', {
    p_actor: actorId,
    ...(version ? { p_version: version } : {}),
  });
  throwRpc(error, 'Failed to load releases');
  const payload = asRecord(data) ?? {};
  return {
    active_version: String(payload.active_version ?? ''),
    open_draft_version:
      typeof payload.open_draft_version === 'string' ? payload.open_draft_version : null,
    selected_version:
      typeof payload.selected_version === 'string' ? payload.selected_version : null,
    releases: Array.isArray(payload.releases) ? (payload.releases as RulesReleaseRecord[]) : [],
    changes: Array.isArray(payload.changes) ? (payload.changes as RulesReleaseChange[]) : [],
    events: Array.isArray(payload.events) ? (payload.events as RulesReleaseEvent[]) : [],
  };
}

async function ensureOpenDraft(
  actorId: string,
  client: TypedSupabaseClient = serviceClient(),
): Promise<string> {
  const workspace = await fetchRulesReleaseWorkspace(actorId, null, client);
  if (workspace.open_draft_version) return workspace.open_draft_version;
  throw new Error('RULES_RELEASE_STATE: no open draft');
}

export async function findAdminRow(
  actorId: string,
  table: RulesReleaseTable,
  rowKey: string,
  client: TypedSupabaseClient = serviceClient(),
): Promise<Record<string, unknown> | null> {
  const { rows } = await fetchRulesReleaseAdminRows(actorId, table, client);
  return rows.find((row) => rowKeyForTable(table, row) === rowKey) ?? null;
}

export async function saveRulesReleaseChange(input: {
  actorId: string;
  table: RulesReleaseTable;
  rowKey: string;
  op: 'insert' | 'update' | 'delete';
  proposed: Record<string, unknown> | null;
  expectedRevision: number | null;
  client?: TypedSupabaseClient;
}): Promise<number> {
  const client = input.client ?? serviceClient();
  const version = await ensureOpenDraft(input.actorId, client);
  const { data, error } = await client.rpc('rules_release_save_change', {
    p_actor: input.actorId,
    p_version: version,
    p_table: input.table,
    p_row_key: input.rowKey,
    p_op: input.op,
    p_proposed: input.proposed == null ? null : asDbJson(input.proposed),
    p_expected_revision: input.expectedRevision as number,
  });
  throwRpc(error, 'Failed to save draft change');
  return typeof data === 'number' ? data : Number(data);
}

function expectedRevisionFromClient(
  loaded: DraftMeta | null,
  clientRevision: number | null | undefined,
  clientProvided: boolean,
): number | null {
  if (clientProvided) return clientRevision ?? null;
  return loaded?.revision ?? null;
}

export function clientDraftRevision(value: unknown): {
  provided: boolean;
  revision: number | null;
} {
  if (value == null) return { provided: false, revision: null };
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { provided: true, revision: value };
  }
  const draft = asRecord(value);
  if (!draft) return { provided: false, revision: null };
  if (draft.revision == null) return { provided: true, revision: null };
  const revision = typeof draft.revision === 'number' ? draft.revision : Number(draft.revision);
  return { provided: true, revision: Number.isFinite(revision) ? revision : null };
}

export async function stageRuleTableWrite(input: {
  actorId: string;
  table: RulesReleaseTable;
  rowKey: string;
  op: 'insert' | 'update' | 'delete';
  patch: Record<string, unknown> | null;
  expectedRevision?: number | null | undefined;
  expectedRevisionProvided?: boolean | undefined;
}): Promise<Record<string, unknown> | null> {
  const before =
    input.op === 'insert' ? null : await findAdminRow(input.actorId, input.table, input.rowKey);
  if (input.op !== 'insert' && !before) {
    throw new Error('Document not found');
  }
  const loaded = draftMetaFromRow(before);
  const expectedRevision = expectedRevisionFromClient(
    loaded,
    input.expectedRevision,
    input.expectedRevisionProvided === true,
  );
  if (input.op === 'delete') {
    await saveRulesReleaseChange({
      actorId: input.actorId,
      table: input.table,
      rowKey: input.rowKey,
      op: 'delete',
      proposed: null,
      expectedRevision,
    });
    return before;
  }
  const snapshotPatch = { ...(input.patch ?? {}) };
  if (input.table !== 'codex_archetype_levels') {
    snapshotPatch.id = input.rowKey;
  }
  const snapshot = completeRuleRow(input.table, snapshotPatch, before);
  await saveRulesReleaseChange({
    actorId: input.actorId,
    table: input.table,
    rowKey: input.rowKey,
    op: input.op === 'insert' || loaded?.op === 'insert' ? 'insert' : 'update',
    proposed: snapshot,
    expectedRevision,
  });
  return snapshot;
}

export async function draftTakenIds(
  actorId: string,
  table: RulesReleaseTable,
  client: TypedSupabaseClient = serviceClient(),
): Promise<Set<string>> {
  const taken = new Set<string>();
  const { rows } = await fetchRulesReleaseAdminRows(actorId, table, client);
  for (const row of rows) {
    const id = row.id == null ? '' : String(row.id);
    if (id) taken.add(id);
  }
  const workspace = await fetchRulesReleaseWorkspace(actorId, null, client);
  for (const change of workspace.changes) {
    if (change.table_name !== table) continue;
    if (change.op !== 'insert' && change.op !== 'delete') continue;
    if (change.row_key) taken.add(change.row_key);
  }
  return taken;
}

export function attachDraftMeta<T extends object>(
  mapped: T,
  row: Record<string, unknown>,
): T & { _draft?: DraftMeta } {
  const draft = draftMetaFromRow(row);
  return draft ? { ...mapped, _draft: draft } : mapped;
}
