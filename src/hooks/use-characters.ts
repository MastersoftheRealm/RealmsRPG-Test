/**
 * useCharacters Hook
 * ====================
 * React Query hooks for character data
 */

'use client';

import type { QueryClient } from '@tanstack/react-query';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { SetStateAction } from 'react';
import {
  getCharacters,
  getCharacter,
  saveCharacterWithConflictRetry,
  deleteCharacter,
  duplicateCharacter,
  type GetCharacterResult,
} from '@/services/character-service';
import { useAuthStore } from '@/stores/auth-store';
import type { Character, CharacterSummary } from '@/types';
import { isGuestCharacterId } from '@/lib/guest-local/ids';
import { listGuestCharacters } from '@/lib/guest-local';
import { isOutOfOrderSaveResponse } from '@/lib/character/dirty-patch';
import {
  applyInventoryPatchToEquipment,
  coerceInventoryPatchCreatedRows,
  filterIdempotentInventoryPatchOps,
  mergeInventoryCreatedRows,
  normalizeEquipmentForInventoryRelational,
  type InventoryPatchPayload,
} from '@/lib/character/inventory-patch';

/** Viewer segment for `characterKeys` (ADR-0013 / TASK-741). */
export function characterViewerId(userId?: string | null): string {
  return userId?.trim() || 'anon';
}

/** Query keys for character data — scoped by viewer (ADR-0013 / TASK-741). */
const characterKeys = {
  all: ['characters'] as const,
  lists: (userId: string) => [...characterKeys.all, 'list', characterViewerId(userId)] as const,
  list: (userId: string) => [...characterKeys.lists(userId)] as const,
  details: (userId: string) => [...characterKeys.all, 'detail', characterViewerId(userId)] as const,
  detail: (userId: string, id: string) => [...characterKeys.details(userId), id] as const,
};

/** Apply a sheet `setCharacter` update onto the detail cache entry. */
export function nextCharacterDetailQueryData(
  prev: GetCharacterResult | undefined,
  update: SetStateAction<Character | null>,
): GetCharacterResult {
  const prevChar = prev?.character ?? null;
  const nextChar = typeof update === 'function' ? update(prevChar) : update;
  return {
    character: nextChar,
    libraryForView: prev?.libraryForView,
    ...(prev?.enrichment ? { enrichment: prev.enrichment } : {}),
  };
}

/** Shallow-merge saved/dirty keys into a cached character (library-add, lock token). */
export function mergeCharacterDetailQueryData(
  prev: GetCharacterResult | undefined,
  patch: Partial<Character>,
): GetCharacterResult | undefined {
  if (!prev?.character) return prev;
  return {
    ...prev,
    character: { ...prev.character, ...patch },
  };
}

/** Merge save `applied` + optional inventory row ids into the detail cache (sheet + library add). */
export function mergeCharacterSaveResultIntoDetailQuery(
  prev: GetCharacterResult | undefined,
  result: {
    applied: Partial<Character>;
    updatedAt?: string | undefined;
    inventoryPatchResult?: {
      createdRows?: Array<{ inventoryRowId: string; bucket: string; position: number }>;
    };
  },
): GetCharacterResult | undefined {
  const applied = { ...result.applied } as Record<string, unknown>;
  const inventoryPatch = applied.inventoryPatch as InventoryPatchPayload | undefined;
  if (inventoryPatch) delete applied.inventoryPatch;

  const prevUpdatedAt =
    typeof prev?.character?.updatedAt === 'string'
      ? prev.character.updatedAt
      : prev?.character?.updatedAt instanceof Date
        ? prev.character.updatedAt.toISOString()
        : undefined;
  const saveIsStale = isOutOfOrderSaveResponse(prevUpdatedAt, result.updatedAt);

  const merged = mergeCharacterDetailQueryData(prev, {
    ...(applied as Partial<Character>),
    ...(result.updatedAt && !saveIsStale ? { updatedAt: result.updatedAt } : {}),
  });
  const created = coerceInventoryPatchCreatedRows(result.inventoryPatchResult?.createdRows ?? []);
  if (!merged?.character) return merged;
  let equipment = merged.character.equipment;
  let equipmentTouched = false;
  if (!saveIsStale && inventoryPatch?.ops?.length) {
    const replay = filterIdempotentInventoryPatchOps(equipment, inventoryPatch);
    if (replay.ops.length > 0) {
      equipment = applyInventoryPatchToEquipment(equipment, replay) as Character['equipment'];
      equipmentTouched = true;
    }
  }
  if (created.length > 0) {
    equipment = mergeInventoryCreatedRows(equipment, created) as Character['equipment'];
    equipmentTouched = true;
  }
  const normalized = normalizeEquipmentForInventoryRelational(equipment) as Character['equipment'];
  if (normalized === equipment && !equipmentTouched) return merged;
  return {
    ...merged,
    character: {
      ...merged.character,
      equipment: normalized,
    },
  };
}

/** Invalidate character list queries for a viewer (`anon` when signed out). */
export function invalidateCharacterLists(queryClient: QueryClient, userId?: string | null): void {
  queryClient.invalidateQueries({ queryKey: characterKeys.lists(userId ?? '') });
}

/** Sheet `setCharacter` — writes `characterKeys.detail` (TASK-750). */
export function patchCharacterDetailQuery(
  queryClient: QueryClient,
  userId: string,
  characterId: string,
  update: SetStateAction<Character | null>,
): void {
  queryClient.setQueryData<GetCharacterResult>(characterKeys.detail(userId, characterId), (prev) =>
    nextCharacterDetailQueryData(prev, update),
  );
}

interface UseCharactersOptions {
  /** When false, the query does not run. */
  enabled?: boolean | undefined;
}

/**
 * Get all characters for the current user, or browser-local guests when signed out.
 */
export function useCharacters(options?: UseCharactersOptions) {
  const { user, initialized } = useAuthStore();
  const userId = user?.uid || '';
  const enabled = (options?.enabled ?? true) && initialized;
  return useQuery({
    queryKey: characterKeys.list(userId),
    queryFn: async (): Promise<CharacterSummary[]> => {
      if (!user) return listGuestCharacters();
      const cloud = await getCharacters();
      const leftover = await listGuestCharacters();
      return leftover.length > 0 ? [...leftover, ...cloud] : cloud;
    },
    enabled,
  });
}

interface UseCharacterOptions {
  /** Sheet passes false so a focus refetch cannot clobber unsaved setQueryData edits. */
  refetchOnWindowFocus?: boolean | undefined;
}

/**
 * Get a single character by ID.
 * Query data is `GetCharacterResult` (character + optional libraryForView).
 */
export function useCharacter(characterId: string | undefined, options?: UseCharacterOptions) {
  const { user, loading: authLoading } = useAuthStore();
  const userId = characterViewerId(user?.uid);
  const guestSheet = isGuestCharacterId(characterId);
  return useQuery({
    queryKey: characterKeys.detail(userId, characterId || ''),
    queryFn: () => getCharacter(characterId || ''),
    enabled: !!characterId && (guestSheet || !authLoading),
    ...(options?.refetchOnWindowFocus !== undefined
      ? { refetchOnWindowFocus: options.refetchOnWindowFocus }
      : {}),
  });
}

/**
 * Save character mutation — dirty-key PATCH + `updatedAt` lock.
 * 409 refetches and retries once (`saveCharacterWithConflictRetry`, ADR-0013 / TASK-746).
 * Pass `mergeOnConflict` to re-apply a local operation onto the remote document
 * (library add); default retries the same dirty keys with the remote token.
 * Success merges `applied` (the body that persisted, including a 409 retry) +
 * `updatedAt` into `characterKeys.detail` (TASK-750) and invalidates the list —
 * not the detail query, so sheet `setQueryData` edits survive.
 */
export function useSaveCharacter() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const userId = characterViewerId(user?.uid);

  return useMutation({
    mutationFn: ({
      id,
      data,
      updatedAt,
      inventorySaveBaseline,
      mergeOnConflict,
    }: {
      id: string;
      data: Partial<Character>;
      updatedAt?: string | Date | null | undefined;
      inventorySaveBaseline?: Record<string, unknown> | null | undefined;
      mergeOnConflict?: (remote: Character) => {
        dirty: Partial<Character>;
        updatedAt?: string | Date | null | undefined;
        inventorySaveBaseline?: Record<string, unknown> | null | undefined;
      };
    }) =>
      saveCharacterWithConflictRetry(id, data, {
        updatedAt: updatedAt ?? data.updatedAt,
        inventorySaveBaseline,
        mergeOnConflict:
          mergeOnConflict ??
          ((remote) => ({
            dirty: data,
            updatedAt: remote.updatedAt,
            inventorySaveBaseline: remote as unknown as Record<string, unknown>,
          })),
      }),
    onSuccess: (result, { id }) => {
      if (result.ok === false) return;
      queryClient.setQueryData<GetCharacterResult>(characterKeys.detail(userId, id), (prev) =>
        mergeCharacterSaveResultIntoDetailQuery(prev, result),
      );
      queryClient.invalidateQueries({ queryKey: characterKeys.lists(userId) });
    },
  });
}

/**
 * Delete character mutation.
 */
export function useDeleteCharacter() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const userId = characterViewerId(user?.uid);

  return useMutation({
    mutationFn: (id: string) => deleteCharacter(id),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: characterKeys.detail(userId, id) });
      queryClient.invalidateQueries({ queryKey: characterKeys.lists(userId) });
    },
  });
}

/**
 * Duplicate character mutation.
 */
export function useDuplicateCharacter() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const userId = characterViewerId(user?.uid);

  return useMutation({
    mutationFn: (id: string) => duplicateCharacter(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: characterKeys.lists(userId) });
    },
  });
}
