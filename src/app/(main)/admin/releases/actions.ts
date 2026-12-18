'use server';

import { requireLiveAdminSession } from '@/lib/admin';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import {
  fetchRulesReleaseWorkspace,
  isRulesReleaseTable,
  type RulesReleaseWorkspace,
} from '@/lib/rules-release';
import { mapRulesReleaseError } from '@/lib/rules-release-error';
import { purgeCodexCollectionPublicCachesBestEffort } from '@/lib/api/public-catalog-cache-purge';
import { invalidateOfficialLibraryPublicCachesFromServerAction } from '@/lib/api/public-catalog-cache-invalidation';
import type { CodexCollection } from '@/lib/codex/collections';

export type ReleasesActionResult = {
  success: boolean;
  error?: string | undefined;
  version?: string | undefined;
  workspace?: RulesReleaseWorkspace | undefined;
};

async function requireAdminActor(): Promise<string> {
  const auth = await requireLiveAdminSession();
  if (!auth.ok) {
    throw new Error(auth.status === 401 ? 'Authentication required' : 'Admin access required');
  }
  return auth.userId;
}

function fail(error: unknown, fallback: string): ReleasesActionResult {
  if (error instanceof Error) {
    return {
      success: false,
      error: mapRulesReleaseError({ message: error.message }, error.message),
    };
  }
  return { success: false, error: fallback };
}

function revalidateAdminReleasePaths(): void {
  revalidatePath('/admin/releases');
  revalidatePath('/admin/codex');
  revalidatePath('/admin/core-rules');
  revalidatePath('/admin/public-library');
  revalidatePath('/admin/sources');
}

function purgeReleasedTables(tables: Iterable<string>): void {
  const seen = new Set<string>();
  for (const table of tables) {
    if (seen.has(table)) continue;
    seen.add(table);
    if (table === 'codex_archetype_levels' || table === 'codex_archetypes') {
      purgeCodexCollectionPublicCachesBestEffort(
        'codex_archetypes',
        'codex_archetypes',
        'Release/Withdraw cache purge',
      );
      continue;
    }
    if (table === 'core_rules' || table.startsWith('codex_')) {
      purgeCodexCollectionPublicCachesBestEffort(
        table as CodexCollection,
        table,
        'Release/Withdraw cache purge',
      );
      continue;
    }
    if (table.startsWith('official_')) {
      invalidateOfficialLibraryPublicCachesFromServerAction(table);
    }
  }
  revalidatePath('/codex');
  revalidatePath('/library');
  revalidateAdminReleasePaths();
}

export async function loadRulesReleaseWorkspace(
  version?: string | null,
): Promise<ReleasesActionResult> {
  try {
    const actorId = await requireAdminActor();
    const workspace = await fetchRulesReleaseWorkspace(actorId, version);
    return { success: true, workspace };
  } catch (error) {
    return fail(error, 'Failed to load releases');
  }
}

export async function createRulesRelease(notes?: string): Promise<ReleasesActionResult> {
  try {
    const actorId = await requireAdminActor();
    const supabase = createServiceRoleClient();
    const { data, error } = await supabase.rpc('rules_release_create', {
      p_actor: actorId,
      ...(notes ? { p_notes: notes } : {}),
    });
    if (error) throw new Error(error.message);
    revalidateAdminReleasePaths();
    const workspace = await fetchRulesReleaseWorkspace(
      actorId,
      typeof data === 'string' ? data : undefined,
    );
    return { success: true, version: typeof data === 'string' ? data : undefined, workspace };
  } catch (error) {
    return fail(error, 'Failed to start a draft');
  }
}

export async function dropRulesReleaseChange(input: {
  version: string;
  table: string;
  rowKey: string;
  expectedRevision: number;
}): Promise<ReleasesActionResult> {
  try {
    const actorId = await requireAdminActor();
    if (!isRulesReleaseTable(input.table)) {
      return { success: false, error: 'Unknown table' };
    }
    const supabase = createServiceRoleClient();
    const { error } = await supabase.rpc('rules_release_drop_change', {
      p_actor: actorId,
      p_version: input.version,
      p_table: input.table,
      p_row_key: input.rowKey,
      p_expected_revision: input.expectedRevision,
    });
    if (error) throw new Error(error.message);
    revalidateAdminReleasePaths();
    const workspace = await fetchRulesReleaseWorkspace(actorId, input.version);
    return { success: true, workspace };
  } catch (error) {
    return fail(error, 'Failed to drop the change');
  }
}

export async function transitionRulesRelease(input: {
  version: string;
  action: 'submit' | 'approve' | 'reject' | 'return' | 'discard';
  note?: string;
}): Promise<ReleasesActionResult> {
  try {
    const actorId = await requireAdminActor();
    const supabase = createServiceRoleClient();
    const { data, error } = await supabase.rpc('rules_release_transition', {
      p_actor: actorId,
      p_version: input.version,
      p_action: input.action,
      ...(input.note ? { p_note: input.note } : {}),
    });
    if (error) throw new Error(error.message);
    revalidateAdminReleasePaths();
    const workspace = await fetchRulesReleaseWorkspace(actorId, input.version);
    return {
      success: true,
      version: typeof data === 'string' ? data : input.version,
      workspace,
    };
  } catch (error) {
    return fail(error, 'Failed to update the release');
  }
}

export async function publishRulesRelease(version: string): Promise<ReleasesActionResult> {
  try {
    const actorId = await requireAdminActor();
    const before = await fetchRulesReleaseWorkspace(actorId, version);
    const tables = before.changes.map((change) => change.table_name);
    const supabase = createServiceRoleClient();
    const { error } = await supabase.rpc('rules_release_publish', {
      p_actor: actorId,
      p_version: version,
    });
    if (error) throw new Error(error.message);
    purgeReleasedTables(tables);
    const workspace = await fetchRulesReleaseWorkspace(actorId, version);
    return { success: true, version, workspace };
  } catch (error) {
    return fail(error, 'Failed to release');
  }
}

export async function withdrawRulesRelease(version: string): Promise<ReleasesActionResult> {
  try {
    const actorId = await requireAdminActor();
    const before = await fetchRulesReleaseWorkspace(actorId, version);
    const tables = before.changes.map((change) => change.table_name);
    const supabase = createServiceRoleClient();
    const { error } = await supabase.rpc('rules_release_withdraw', {
      p_actor: actorId,
      p_version: version,
    });
    if (error) throw new Error(error.message);
    purgeReleasedTables(tables);
    const workspace = await fetchRulesReleaseWorkspace(actorId, version);
    return { success: true, version, workspace };
  } catch (error) {
    return fail(error, 'Failed to withdraw');
  }
}
