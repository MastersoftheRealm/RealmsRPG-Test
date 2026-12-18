'use server';

import { requireLiveAdminSession } from '@/lib/admin';
import { recordCodexChange, type RecordCodexChangeInput } from '@/lib/codex-changelog';
import { featTagsToNormalizeInput, parseFeatTagsFromDb } from '@/lib/codex/feat-tags';
import { fromPublicTable, type PublicTableName } from '@/lib/supabase/database';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import {
  completeRuleRow,
  draftMetaFromRow,
  draftTakenIds,
  fetchRulesReleaseAdminRows,
  findAdminRow,
  isMetadataOnlyPatch,
  isRulesReleaseTable,
  saveRulesReleaseChange,
} from '@/lib/rules-release';
import { mapRulesReleaseError } from '@/lib/rules-release-error';
import {
  assertCodexCollection,
  isColumnarCollection,
  type CodexCollection,
} from '@/lib/codex/collections';
import { assertCodexAdminPayloadKeys, toColumnarPayload, toDbPayload } from './codex-column-map';
import { allocateCodexNumericId, fetchRetiredIds } from '@/lib/codex/id-allocation';
import { findReferencesInRows, REFERENCE_PROBES } from '@/lib/codex/references';
import {
  buildArchetypeLevelRows,
  buildArchetypeRow,
  type SaveArchetypeWithPathInput,
} from './codex-archetype-write';
import { coreRulesDocumentNumberError } from '../core-rules/core-rules-number';
import {
  isRulesPublishGuardError,
  RULES_PUBLISH_GUARD_MESSAGE,
} from '@/lib/rules-publish-guard-error';
import {
  buildSaveArchetypePathValidationContext,
  normalizeSaveArchetypeWithPathInput,
  parseSaveArchetypeNumericId,
  saveArchetypeWithPathInputError,
  saveArchetypeWithPathPublishError,
} from '@/lib/codex-archetype-path-save-validation';

const MAX_REPORTED_REFERENCES = 20;

function revalidateAdminCodexPaths(): void {
  revalidatePath('/admin/codex');
  revalidatePath('/admin/sources');
  revalidatePath('/admin/core-rules');
  revalidatePath('/admin/releases');
}

const CONFLICT_MESSAGE =
  'This entity changed since you opened it. Reload the page and reapply your edit.';

async function requireAdmin() {
  const auth = await requireLiveAdminSession();
  if (!auth.ok) {
    throw new Error(auth.status === 401 ? 'Authentication required' : 'Admin access required');
  }
  return auth.userId;
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 150);
}

function getTableName(collection: CodexCollection): string {
  return collection;
}

/**
 * The changelog is an audit trail, not part of the mutation. A failed insert used to invert a
 * completed write into `{ success: false }`, which made admins retry and duplicate the entity.
 * Same contract as the role-change audit in api/admin/users/update-role.
 */
async function recordCodexChangeBestEffort(input: RecordCodexChangeInput): Promise<void> {
  try {
    await recordCodexChange(input);
  } catch (err) {
    console.error('[Admin Codex] changelog write failed (mutation kept):', err);
  }
}

/** Run DB `normalize_feat_tags` on admin feat saves so merges stay canonical. */
async function applyFeatTagNormalization(
  collection: CodexCollection,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (collection !== 'codex_feats' || !('tags' in data)) return data;
  const input = featTagsToNormalizeInput(parseFeatTagsFromDb(data.tags));
  if (!input) return { ...data, tags: null };
  const supabase = createServiceRoleClient();
  const { data: normalized, error } = await supabase.rpc('normalize_feat_tags', {
    tag_string: input,
  });
  if (error || normalized == null || normalized === '') {
    return data;
  }
  return { ...data, tags: normalized };
}

function serviceTable(client: ReturnType<typeof createServiceRoleClient>, table: string) {
  return fromPublicTable(client, table as PublicTableName);
}

function throwIfWriteFailed(error: { code?: string | undefined; message: string } | null): void {
  if (!error) return;
  if (isRulesPublishGuardError(error)) {
    throw new Error(RULES_PUBLISH_GUARD_MESSAGE);
  }
  throw new Error(mapRulesReleaseError(error, error.message));
}

function adminWriteError(e: unknown, fallback: string): string {
  if (e instanceof Error) {
    if (isRulesPublishGuardError({ message: e.message })) return RULES_PUBLISH_GUARD_MESSAGE;
    return mapRulesReleaseError(
      {
        message: e.message,
        code: 'code' in e ? String((e as { code?: string }).code ?? '') : undefined,
      },
      e.message,
    );
  }
  return fallback;
}

async function fetchRowById(
  table: string,
  id: string,
  actorId: string,
): Promise<Record<string, unknown> | null> {
  if (isRulesReleaseTable(table)) {
    return findAdminRow(actorId, table, id);
  }
  const supabase = createServiceRoleClient();
  const { data, error } = await serviceTable(supabase, table)
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Record<string, unknown> | null) ?? null;
}

type ArchetypeSnapshot = {
  archetype: Record<string, unknown>;
  levels: Record<string, unknown>[];
};

async function getArchetypeSnapshot(
  archetypeId: string,
  actorId: string,
): Promise<ArchetypeSnapshot | null> {
  const archetype = await findAdminRow(actorId, 'codex_archetypes', archetypeId);
  if (!archetype) return null;

  const { rows } = await fetchRulesReleaseAdminRows(actorId, 'codex_archetype_levels');
  const levels = rows
    .filter((row) => String(row.archetype_id ?? '') === archetypeId)
    .sort((a, b) => Number(a.level ?? 0) - Number(b.level ?? 0));

  return { archetype, levels };
}

/** Inbound references to a codex row, as display strings. Empty when nothing points at it. */
async function findCodexReferences(collection: CodexCollection, id: string): Promise<string[]> {
  const probes = REFERENCE_PROBES[collection];
  if (!probes || !id) return [];
  const supabase = createServiceRoleClient();
  const found: string[] = [];

  for (const probe of probes) {
    const { data, error } = await serviceTable(supabase, probe.table).select(probe.selectColumns);
    if (error) {
      console.error('[Admin Codex] reference scan failed for', probe.table, error.message);
      continue;
    }
    const sourceRows = isRulesReleaseTable(probe.table)
      ? (await fetchRulesReleaseAdminRows(await requireAdmin(), probe.table)).rows
      : ((data ?? []) as unknown as Record<string, unknown>[]);
    const rows = sourceRows.filter(
      (row) => !(probe.table === collection && String(row.id ?? '') === id),
    );
    found.push(...findReferencesInRows(probe, rows, id));
  }

  return found;
}

export async function createCodexDoc(
  collection: CodexCollection,
  id: string | undefined,
  data: Record<string, unknown>,
): Promise<{ success: boolean; id?: string | undefined; error?: string | undefined }> {
  try {
    const changedByUserId = await requireAdmin();
    const safeCollection = assertCodexCollection(collection);
    const numberError =
      safeCollection === 'core_rules' ? coreRulesDocumentNumberError(id ?? '', data) : null;
    if (numberError) return { success: false, error: numberError };
    const supabase = createServiceRoleClient();
    const table = getTableName(safeCollection);

    const shouldAllocateNumeric = isColumnarCollection(safeCollection);
    // Prefer numeric IDs for codex reference data so renaming doesn't imply ID changes.
    let docId = sanitizeId(id ?? '');
    if (!docId && shouldAllocateNumeric) {
      docId = await allocateCodexNumericId(supabase, table, table, changedByUserId);
    }
    docId = docId || `doc_${Date.now()}`;

    // Retired ids belong to deleted entities that saved characters may still reference.
    const retiredIds = shouldAllocateNumeric
      ? await fetchRetiredIds(supabase, table)
      : new Set<string>();

    const draftIds = isRulesReleaseTable(table)
      ? await draftTakenIds(changedByUserId, table)
      : new Set<string>();

    // Small retry loop for rare concurrency collisions.
    for (let attempt = 0; attempt < 3; attempt++) {
      const existing =
        draftIds.has(docId) ||
        (await serviceTable(supabase, table).select('id').eq('id', docId).maybeSingle()).data;
      if (!existing && !retiredIds.has(docId)) break;
      if (!shouldAllocateNumeric)
        return { success: false, error: `Document ${docId} already exists` };
      docId = await allocateCodexNumericId(supabase, table, table, changedByUserId);
    }

    let committed = false;
    try {
      if (!isRulesReleaseTable(table)) {
        throw new Error('Unknown collection');
      }
      if (shouldAllocateNumeric) {
        assertCodexAdminPayloadKeys(safeCollection, data);
        const normalizedData = await applyFeatTagNormalization(safeCollection, data);
        const payload = toColumnarPayload(safeCollection, normalizedData);
        const dbPayload = toDbPayload(safeCollection, { id: docId, ...payload });
        const snapshot = completeRuleRow(table, dbPayload);
        await saveRulesReleaseChange({
          actorId: changedByUserId,
          table,
          rowKey: docId,
          op: 'insert',
          proposed: snapshot,
          expectedRevision: null,
        });
        committed = true;
        await recordCodexChangeBestEffort({
          entityType: safeCollection,
          entityId: docId,
          operation: 'create',
          changedByUserId,
          beforeData: null,
          afterData: snapshot,
        });
      } else {
        const snapshot = completeRuleRow(table, { id: docId, data });
        await saveRulesReleaseChange({
          actorId: changedByUserId,
          table,
          rowKey: docId,
          op: 'insert',
          proposed: snapshot,
          expectedRevision: null,
        });
        committed = true;
        await recordCodexChangeBestEffort({
          entityType: safeCollection,
          entityId: docId,
          operation: 'create',
          changedByUserId,
          beforeData: null,
          afterData: snapshot,
        });
      }
      return { success: true, id: docId };
    } finally {
      if (committed) {
        revalidateAdminCodexPaths();
      }
    }
  } catch (e) {
    return { success: false, error: adminWriteError(e, 'Failed to create') };
  }
}

export async function updateCodexDoc(
  collection: CodexCollection,
  id: string,
  data: Record<string, unknown>,
  options?:
    | {
        expectedUpdatedAt?: string | undefined;
        expectedRevision?: number | null | undefined;
      }
    | undefined,
): Promise<{
  success: boolean;
  error?: string | undefined;
  conflict?: boolean | undefined;
  updatedAt?: string | undefined;
}> {
  try {
    const changedByUserId = await requireAdmin();
    const safeCollection = assertCodexCollection(collection);
    const numberError =
      safeCollection === 'core_rules' ? coreRulesDocumentNumberError(id, data) : null;
    if (numberError) return { success: false, error: numberError };
    const supabase = createServiceRoleClient();
    const table = getTableName(safeCollection);

    const before = await fetchRowById(table, id, changedByUserId);
    if (!before) {
      return { success: false, error: 'Document not found' };
    }

    // Optimistic lock: only enforced when the caller sends the version it loaded, so callers
    // that never read `updated_at` (and tables that do not have the column yet) are unaffected.
    const currentUpdatedAt = typeof before.updated_at === 'string' ? before.updated_at : null;
    const expectedUpdatedAt = options?.expectedUpdatedAt;
    const lockOn = expectedUpdatedAt && currentUpdatedAt ? currentUpdatedAt : null;
    if (expectedUpdatedAt && currentUpdatedAt && expectedUpdatedAt !== currentUpdatedAt) {
      return { success: false, conflict: true, error: CONFLICT_MESSAGE };
    }

    let afterRow: Record<string, unknown> | null = null;
    let committed = false;
    try {
      if (isMetadataOnlyPatch(data)) {
        const patch = { ...data };
        delete patch.expectedUpdatedAt;
        delete patch.updatedAt;
        if (currentUpdatedAt) patch.updated_at = new Date().toISOString();
        let query = serviceTable(supabase, table).update(patch).eq('id', id);
        if (lockOn) query = query.eq('updated_at', lockOn);
        const { data: after, error } = await query.select('*').maybeSingle();
        throwIfWriteFailed(error);
        if (!after) return { success: false, conflict: true, error: CONFLICT_MESSAGE };
        afterRow = after as Record<string, unknown>;
        committed = true;
      } else if (!isRulesReleaseTable(table)) {
        throw new Error('Unknown collection');
      } else if (isColumnarCollection(safeCollection)) {
        assertCodexAdminPayloadKeys(safeCollection, data);
        const normalizedData = await applyFeatTagNormalization(safeCollection, data);
        const payload = toColumnarPayload(safeCollection, normalizedData);
        const dbPayload = toDbPayload(safeCollection, payload);
        const snapshot = completeRuleRow(table, { ...dbPayload, id }, before);
        const expectedRevision =
          options && 'expectedRevision' in options
            ? (options.expectedRevision ?? null)
            : (draftMetaFromRow(before)?.revision ?? null);
        await saveRulesReleaseChange({
          actorId: changedByUserId,
          table,
          rowKey: id,
          op: draftMetaFromRow(before)?.op === 'insert' ? 'insert' : 'update',
          proposed: snapshot,
          expectedRevision,
        });
        afterRow = snapshot;
        committed = true;
      } else {
        const coreData =
          data && typeof data === 'object' && !Array.isArray(data)
            ? Object.fromEntries(Object.entries(data).filter(([key]) => key !== '_draft'))
            : data;
        const snapshot = completeRuleRow(table, { id, data: coreData }, before);
        const expectedRevision =
          options && 'expectedRevision' in options
            ? (options.expectedRevision ?? null)
            : (draftMetaFromRow(before)?.revision ?? null);
        await saveRulesReleaseChange({
          actorId: changedByUserId,
          table,
          rowKey: id,
          op: draftMetaFromRow(before)?.op === 'insert' ? 'insert' : 'update',
          proposed: snapshot,
          expectedRevision,
        });
        afterRow = snapshot;
        committed = true;
      }

      if (committed && afterRow) {
        await recordCodexChangeBestEffort({
          entityType: safeCollection,
          entityId: id,
          operation: 'update',
          changedByUserId,
          beforeData: before,
          afterData: afterRow,
        });
      }

      const afterUpdatedAt =
        typeof afterRow?.updated_at === 'string' ? afterRow.updated_at : undefined;
      return { success: true, updatedAt: afterUpdatedAt };
    } finally {
      if (committed) {
        revalidateAdminCodexPaths();
      }
    }
  } catch (e) {
    return { success: false, error: adminWriteError(e, 'Failed to update') };
  }
}

export async function deleteCodexDoc(
  collection: CodexCollection,
  id: string,
  options?: { acknowledgeReferences?: boolean | undefined },
): Promise<{ success: boolean; error?: string | undefined; references?: string[] | undefined }> {
  try {
    const changedByUserId = await requireAdmin();
    const safeCollection = assertCodexCollection(collection);
    const table = getTableName(safeCollection);
    const before = await fetchRowById(table, id, changedByUserId);

    if (!options?.acknowledgeReferences) {
      const references = await findCodexReferences(safeCollection, id);
      if (references.length > 0) {
        return {
          success: false,
          references: references.slice(0, MAX_REPORTED_REFERENCES),
          error: `${references.length} entities still reference this entry.`,
        };
      }
    }

    let committed = false;
    try {
      if (!isRulesReleaseTable(table)) throw new Error('Unknown collection');
      const expectedRevision = draftMetaFromRow(before)?.revision ?? null;
      await saveRulesReleaseChange({
        actorId: changedByUserId,
        table,
        rowKey: id,
        op: 'delete',
        proposed: null,
        expectedRevision,
      });
      committed = true;

      if (before) {
        await recordCodexChangeBestEffort({
          entityType: safeCollection,
          entityId: id,
          operation: 'delete',
          changedByUserId,
          beforeData: before,
          afterData: null,
        });
      }

      return { success: true };
    } finally {
      if (committed) {
        revalidateAdminCodexPaths();
      }
    }
  } catch (e) {
    return { success: false, error: adminWriteError(e, 'Failed to delete') };
  }
}

export async function saveArchetypeWithPath(
  payload: SaveArchetypeWithPathInput,
): Promise<{ success: boolean; error?: string | undefined; id?: string | undefined }> {
  try {
    const changedByUserId = await requireAdmin();
    const validationError = saveArchetypeWithPathInputError(payload);
    if (validationError) return { success: false, error: validationError };
    const normalizedPayload = normalizeSaveArchetypeWithPathInput(payload);

    const supabase = createServiceRoleClient();
    const publishContext = await buildSaveArchetypePathValidationContext(
      supabase,
      normalizedPayload,
    );
    const publishError = saveArchetypeWithPathPublishError(normalizedPayload, publishContext);
    if (publishError) return { success: false, error: publishError };
    const parsedId = parseSaveArchetypeNumericId(normalizedPayload.id);
    const id =
      parsedId ??
      (await allocateCodexNumericId(
        supabase,
        'codex_archetypes',
        'codex_archetypes',
        changedByUserId,
      ));
    const beforeSnapshot = await getArchetypeSnapshot(id, changedByUserId);
    const existingLevels = beforeSnapshot?.levels ?? [];

    const cleanLevels = buildArchetypeLevelRows(id, normalizedPayload.levels);

    const levelNumbers = cleanLevels.map((row) => Number(row.level));
    if (new Set(levelNumbers).size !== levelNumbers.length) {
      return {
        success: false,
        error: 'Duplicate levels in the progression; each level may appear once.',
      };
    }

    if (cleanLevels.length === 0 && existingLevels.length > 0) {
      return {
        success: false,
        error:
          `Refusing to save: this would delete all ${existingLevels.length} progression level(s) for this archetype. ` +
          'Add the levels back, or delete the archetype itself if that is the intent.',
      };
    }

    let committed = false;
    try {
      const parentBefore = beforeSnapshot?.archetype ?? null;
      const parentRow = completeRuleRow(
        'codex_archetypes',
        { ...buildArchetypeRow(id, normalizedPayload), id },
        parentBefore,
      );
      await saveRulesReleaseChange({
        actorId: changedByUserId,
        table: 'codex_archetypes',
        rowKey: id,
        op: parentBefore
          ? draftMetaFromRow(parentBefore)?.op === 'insert'
            ? 'insert'
            : 'update'
          : 'insert',
        proposed: parentRow,
        expectedRevision: draftMetaFromRow(parentBefore)?.revision ?? null,
      });
      committed = true;

      await stageArchetypeLevels(changedByUserId, id, existingLevels, cleanLevels);

      const afterSnapshot = await getArchetypeSnapshot(id, changedByUserId);
      if (!afterSnapshot) throw new Error('Failed to load saved archetype snapshot');

      await recordCodexChangeBestEffort({
        entityType: 'codex_archetypes',
        entityId: id,
        operation: beforeSnapshot ? 'update' : 'create',
        changedByUserId,
        beforeData: beforeSnapshot as Record<string, unknown> | null,
        afterData: afterSnapshot as Record<string, unknown> | null,
      });

      return { success: true, id };
    } finally {
      if (committed) {
        revalidateAdminCodexPaths();
      }
    }
  } catch (e) {
    return {
      success: false,
      error: adminWriteError(e, 'Failed to save archetype path data'),
    };
  }
}

/**
 * `codex_archetype_levels` has UNIQUE (archetype_id, level), so the replace runs inside
 * `replace_archetype_levels`, which deletes and re-inserts in one transaction.
 * Parent upsert and levels replace stay two transactions: a refused levels step can leave a
 * non-mechanical parent edit saved, and the admin sees the guard message.
 */
async function stageArchetypeLevels(
  actorId: string,
  archetypeId: string,
  existingLevels: Record<string, unknown>[],
  incoming: Record<string, unknown>[],
): Promise<void> {
  const incomingKeys = new Set(incoming.map((row) => `${archetypeId}:${String(row.level ?? '')}`));
  for (const row of incoming) {
    const rowKey = `${archetypeId}:${String(row.level ?? '')}`;
    const before = existingLevels.find(
      (level) => `${archetypeId}:${String(level.level ?? '')}` === rowKey,
    );
    const snapshot = completeRuleRow(
      'codex_archetype_levels',
      { ...row, archetype_id: archetypeId },
      before ?? null,
    );
    await saveRulesReleaseChange({
      actorId,
      table: 'codex_archetype_levels',
      rowKey,
      op: before ? (draftMetaFromRow(before)?.op === 'insert' ? 'insert' : 'update') : 'insert',
      proposed: snapshot,
      expectedRevision: draftMetaFromRow(before)?.revision ?? null,
    });
  }
  for (const level of existingLevels) {
    const rowKey = `${archetypeId}:${String(level.level ?? '')}`;
    if (incomingKeys.has(rowKey)) continue;
    await saveRulesReleaseChange({
      actorId,
      table: 'codex_archetype_levels',
      rowKey,
      op: 'delete',
      proposed: null,
      expectedRevision: draftMetaFromRow(level)?.revision ?? null,
    });
  }
}
