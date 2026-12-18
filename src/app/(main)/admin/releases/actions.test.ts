import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSupabase } from '@/lib/codex/fake-supabase';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/admin', () => ({
  requireLiveAdminSession: vi.fn(async () => ({ ok: true, userId: 'admin-1' })),
}));
vi.mock('@/lib/supabase/server', () => ({ createServiceRoleClient: vi.fn(() => currentDb) }));
vi.mock('@/lib/api/public-catalog-cache-purge', () => ({
  purgeCodexCollectionPublicCachesBestEffort: vi.fn(),
}));
vi.mock('@/lib/api/public-catalog-cache-invalidation', () => ({
  invalidateOfficialLibraryPublicCachesFromServerAction: vi.fn(),
}));

import {
  createRulesRelease,
  dropRulesReleaseChange,
  loadRulesReleaseWorkspace,
  publishRulesRelease,
  transitionRulesRelease,
  withdrawRulesRelease,
} from './actions';
import { requireLiveAdminSession } from '@/lib/admin';
import { purgeCodexCollectionPublicCachesBestEffort } from '@/lib/api/public-catalog-cache-purge';
import { invalidateOfficialLibraryPublicCachesFromServerAction } from '@/lib/api/public-catalog-cache-invalidation';
import { revalidatePath } from 'next/cache';

let currentDb: FakeSupabase;

beforeEach(() => {
  currentDb = new FakeSupabase({
    rules_releases: [],
  });
  currentDb.releaseChanges.push({
    table_name: 'codex_parts',
    row_key: '901',
    op: 'update',
    revision: 1,
    proposed_row: { id: '901', description: 'Fixed.' },
  });
  vi.mocked(requireLiveAdminSession).mockResolvedValue({ ok: true, userId: 'admin-1' });
});

describe('releases actions', () => {
  it('loads the workspace with the session user id', async () => {
    const result = await loadRulesReleaseWorkspace();
    expect(result.success).toBe(true);
    expect(currentDb.rpcCalls[0]).toEqual({
      name: 'rules_release_workspace',
      args: { p_actor: 'admin-1' },
    });
  });

  it('creates a draft with the session user id', async () => {
    const result = await createRulesRelease('notes');
    expect(result.success).toBe(true);
    expect(currentDb.rpcCalls).toEqual(
      expect.arrayContaining([
        { name: 'rules_release_create', args: { p_actor: 'admin-1', p_notes: 'notes' } },
      ]),
    );
  });

  it('maps a locked numeric release to the operational message', async () => {
    currentDb.nextWriteError = {
      code: 'PGR01',
      message: 'RULES_PUBLISH_GUARD: numeric release blocked',
    };
    const result = await publishRulesRelease('soc-v2');
    expect(result.success).toBe(false);
    expect(result.error).toBe(
      'Number or rules changes are locked until players can accept or defer rules updates. Text and typo fixes can still be released.',
    );
  });

  it('maps a draft conflict to the reload message', async () => {
    currentDb.nextWriteError = {
      code: 'PGR02',
      message: 'RULES_RELEASE_STATE: draft row changed',
    };
    const result = await dropRulesReleaseChange({
      version: 'soc-v2',
      table: 'codex_parts',
      rowKey: '901',
      expectedRevision: 1,
    });
    expect(result.success).toBe(false);
    expect(result.error).toBe(
      'This entity changed since you opened it. Reload the page and reapply your edit.',
    );
  });

  it('purges public caches after a successful release', async () => {
    const result = await publishRulesRelease('soc-v2');
    expect(result.success).toBe(true);
    expect(purgeCodexCollectionPublicCachesBestEffort).toHaveBeenCalledWith(
      'codex_parts',
      'codex_parts',
      'Release/Withdraw cache purge',
    );
    expect(revalidatePath).toHaveBeenCalledWith('/codex');
    expect(revalidatePath).toHaveBeenCalledWith('/library');
  });

  it('purges official tags after a successful withdraw', async () => {
    currentDb.releaseChanges.splice(0, currentDb.releaseChanges.length, {
      table_name: 'official_powers',
      row_key: 'p1',
      op: 'update',
      revision: 1,
      proposed_row: { id: 'p1' },
    });
    const result = await withdrawRulesRelease('soc-v2');
    expect(result.success).toBe(true);
    expect(invalidateOfficialLibraryPublicCachesFromServerAction).toHaveBeenCalledWith(
      'official_powers',
    );
  });

  it('passes the session user id on submit', async () => {
    await transitionRulesRelease({ version: 'soc-v2', action: 'submit' });
    expect(currentDb.rpcCalls).toEqual(
      expect.arrayContaining([
        {
          name: 'rules_release_transition',
          args: {
            p_actor: 'admin-1',
            p_version: 'soc-v2',
            p_action: 'submit',
          },
        },
      ]),
    );
  });
});
