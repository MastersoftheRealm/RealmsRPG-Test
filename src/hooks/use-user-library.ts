/**
 * User Library Hooks
 * ===================
 * React Query hooks for user-specific library data (powers, techniques, items, creatures).
 * Uses /api/user/library (Supabase).
 */

'use client';

import { useMemo, useCallback } from 'react';
import {
  useQuery,
  useMutation,
  useQueryClient,
  type QueryClient,
  UseQueryResult,
  UseMutationResult,
} from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth-store';
import { apiFetch } from '@/lib/api-client';
import { guestLocal } from '@/lib/guest-local';
import { isGuestLocalId } from '@/lib/guest-local/ids';
import type { GuestKind, GuestRecord } from '@/lib/guest-local/backend';
import { fetchUserLibraryCounts } from '@/services/library-service';
import type { LibraryTabCounts } from '@/lib/library/library-tab-counts';
import { useCodexSpecies } from './use-codex';
import type { Species } from './codex-types';
import { readRecordImageUrl } from '@/components/guided-creator/guided-choice-image';
import { COMBAT_DEFAULTS } from '@/rules/constants';

export type {
  LibraryItemType,
  LibraryItemByType,
  LibraryRow,
  SavedPart,
  SavedDamage,
  SavedProperty,
  LibraryPower,
  LibraryTechnique,
  LibraryItem,
  LibrarySpecies,
  LibraryCreature,
  UserPower,
  UserTechnique,
  UserItem,
  UserSpecies,
  UserCreature,
} from '@/types/library';

import type {
  LibraryItemType,
  LibraryPower,
  LibraryTechnique,
  LibraryItem,
  LibrarySpecies,
  LibraryCreature,
  UserSpecies,
} from '@/types/library';

// =============================================================================
// Query Keys
// =============================================================================

/** One canonical query key per library type, keyed by user id. */
const libraryQueryKey = (type: LibraryItemType, userId: string) =>
  [`user-${type}`, userId] as const;

export const userLibraryKeys = {
  countsRoot: ['user-library-counts'] as const,
  counts: (userId: string) => ['user-library-counts', userId] as const,
};

/** Keys delete/duplicate and creator save must invalidate (collection + tab badges). */
export function userLibraryAfterMutationKeys(type: LibraryItemType, userId: string) {
  return [libraryQueryKey(type, userId), userLibraryKeys.counts(userId)] as const;
}

/** Refresh My Library list + tab counts after save, delete, duplicate, or rename. */
export async function invalidateUserLibraryAfterMutation(
  queryClient: QueryClient,
  type: LibraryItemType,
  userId: string,
): Promise<void> {
  for (const queryKey of userLibraryAfterMutationKeys(type, userId)) {
    await queryClient.invalidateQueries({ queryKey, refetchType: 'all' });
  }
}

// =============================================================================
// Fetch Functions
// =============================================================================

const API_BASE = '/api/user/library';

async function fetchLibrary<T>(type: LibraryItemType, userId: string): Promise<T[]> {
  const local = (await guestLocal.list(type)) as T[];
  if (!userId) return local;
  const cloud = await apiFetch<T[]>(`${API_BASE}/${type}`);
  return local.length > 0 ? [...local, ...cloud] : cloud;
}

async function deleteLibraryItem(type: LibraryItemType, docId: string): Promise<void> {
  if (isGuestLocalId(docId)) {
    await guestLocal.remove(type, docId);
    return;
  }
  await apiFetch(`${API_BASE}/${type}/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  });
}

async function duplicateLibraryItem(type: string, docId: string): Promise<string> {
  if (isGuestLocalId(docId)) {
    const existing = await guestLocal.get<GuestRecord>(type as GuestKind, docId);
    if (!existing) throw new Error('Library item not found');
    const copyId = `local-${crypto.randomUUID()}`;
    await guestLocal.put(type as GuestKind, {
      ...existing,
      id: copyId,
      docId: copyId,
      name: `${String(existing.name ?? 'Item')} (Copy)`,
      updatedAt: new Date().toISOString(),
    });
    return copyId;
  }
  const result = await apiFetch<{ id: string }>(`${API_BASE}/${type}`, {
    method: 'POST',
    body: JSON.stringify({ duplicateOf: docId }),
  });
  return result.id;
}

// =============================================================================
// Hooks
// =============================================================================

/**
 * Generic user-library query hook. The six named hooks below are thin,
 * type-bound wrappers over this factory (previously six copy-paste hooks). (DUP-06)
 */
function useUserLibrary<T>(
  type: LibraryItemType,
  options?: { enabled?: boolean | undefined },
): UseQueryResult<T[], Error> {
  const { user } = useAuthStore();
  const userId = user?.uid || '';
  const enabled = options?.enabled ?? true;

  return useQuery({
    queryKey: libraryQueryKey(type, userId || 'guest'),
    queryFn: () => fetchLibrary<T>(type, userId),
    enabled,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export const useUserPowers = (options?: { enabled?: boolean | undefined }) =>
  useUserLibrary<LibraryPower>('powers', options);

export const useUserTechniques = (options?: { enabled?: boolean | undefined }) =>
  useUserLibrary<LibraryTechnique>('techniques', options);

export const useUserEmpoweredTechniques = (options?: { enabled?: boolean | undefined }) =>
  useUserLibrary<LibraryTechnique>('empowered-techniques', options);

export const useUserItems = (options?: { enabled?: boolean | undefined }) =>
  useUserLibrary<LibraryItem>('items', options);

export const useUserCreatures = (options?: { enabled?: boolean | undefined }) =>
  useUserLibrary<LibraryCreature>('creatures', options);

export const useUserSpecies = (options?: { enabled?: boolean | undefined }) =>
  useUserLibrary<LibrarySpecies>('species', options);

export function useUserLibraryCounts(options?: {
  enabled?: boolean | undefined;
}): UseQueryResult<LibraryTabCounts, Error> {
  const { user } = useAuthStore();
  const userId = user?.uid || '';
  const enabled = options?.enabled ?? true;

  return useQuery({
    queryKey: userLibraryKeys.counts(userId || 'guest'),
    queryFn: async () => {
      const [powers, techniques, empoweredTechniques, items, creatures] = await Promise.all([
        guestLocal.list('powers'),
        guestLocal.list('techniques'),
        guestLocal.list('empowered-techniques'),
        guestLocal.list('items'),
        guestLocal.list('creatures'),
      ]);
      const weapons = items.filter((row) => row.type === 'weapon' || row.armamentType === 'weapon');
      const armor = items.filter((row) => row.type === 'armor' || row.armamentType === 'armor');
      const shields = items.filter((row) => row.type === 'shield' || row.armamentType === 'shield');
      const localCounts = {
        powers: powers.length,
        techniques: techniques.length,
        empoweredTechniques: empoweredTechniques.length,
        weapons: weapons.length,
        armor: armor.length,
        shields: shields.length,
        creatures: creatures.length,
        enhanced: 0,
      };
      if (!userId) return localCounts;
      const cloud = await fetchUserLibraryCounts();
      return {
        powers: cloud.powers + localCounts.powers,
        techniques: cloud.techniques + localCounts.techniques,
        empoweredTechniques: cloud.empoweredTechniques + localCounts.empoweredTechniques,
        weapons: cloud.weapons + localCounts.weapons,
        armor: cloud.armor + localCounts.armor,
        shields: cloud.shields + localCounts.shields,
        creatures: cloud.creatures + localCounts.creatures,
        enhanced: cloud.enhanced,
      };
    },
    enabled,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

/** Normalize user species to Species shape for use in character creator, sheet, and codex. */
export function userSpeciesToSpecies(u: UserSpecies): Species {
  const sizes = u.sizes?.length ? u.sizes : u.size ? [u.size] : ['Medium'];
  const imageUrl = readRecordImageUrl(u);
  return {
    id: u.id,
    name: u.name,
    description: u.description ?? '',
    type: u.type ?? '',
    size: sizes[0] ?? 'Medium',
    sizes,
    speed: u.speed ?? COMBAT_DEFAULTS.BASE_SPEED,
    traits: [],
    species_traits: u.species_traits ?? [],
    ancestry_traits: u.ancestry_traits ?? [],
    flaws: u.flaws ?? [],
    characteristics: u.characteristics ?? [],
    skills: u.skills ?? [],
    languages: u.languages ?? [],
    ave_height: u.ave_height,
    ave_weight: u.ave_weight,
    adulthood_lifespan: u.adulthood_lifespan,
    image_url: imageUrl,
  };
}

/** Merged species list: user (My Codex) first, then codex (public). Use for species step, skills step, and character sheet so user-created species can be selected and resolved. */
export function useMergedSpecies(options?: {
  enabled?: boolean | undefined;
}): UseQueryResult<Species[], Error> {
  const enabled = options?.enabled ?? true;
  const {
    data: codexSpecies = [],
    isLoading: codexLoading,
    error: codexError,
    refetch: refetchCodex,
  } = useCodexSpecies({ enabled });
  const {
    data: userSpecies = [],
    isLoading: userLoading,
    error: userError,
    refetch: refetchUser,
  } = useUserSpecies({ enabled });

  const merged = useMemo(() => {
    const codex = (codexSpecies ?? []) as Species[];
    const user = (userSpecies ?? []).map(userSpeciesToSpecies);
    return [...user, ...codex];
  }, [codexSpecies, userSpecies]);

  const isLoading = codexLoading || userLoading;
  const error = codexError ?? userError;

  const refetch = useCallback(async () => {
    await Promise.all([refetchCodex(), refetchUser()]);
  }, [refetchCodex, refetchUser]);

  return useMemo(
    () =>
      ({
        data: merged,
        isLoading,
        error: error ?? null,
        isError: !!error,
        refetch,
        status: isLoading ? 'pending' : error ? 'error' : 'success',
        isSuccess: !error && !isLoading,
        isPending: isLoading,
        isFetching: isLoading,
        failureCount: 0,
        failureReason: null,
        isStale: false,
        isFetched: true,
        fetchStatus: 'idle',
        dataUpdatedAt: 0,
        errorUpdatedAt: 0,
        isRefetching: false,
        isRefetchError: false,
        isLoadingError: false,
        isPaused: false,
      }) as unknown as UseQueryResult<Species[], Error>,
    [merged, isLoading, error, refetch],
  );
}

// =============================================================================
// Generic Mutation Factories
// =============================================================================

/** Generic delete mutation for any library type */
function useDeleteLibraryItem(type: LibraryItemType): UseMutationResult<void, Error, string> {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (docId: string) => deleteLibraryItem(type, docId),
    onSuccess: () => {
      const uid = user?.uid || 'guest';
      void invalidateUserLibraryAfterMutation(queryClient, type, uid);
    },
  });
}

/** Generic duplicate mutation for any library type */
function useDuplicateLibraryItem(type: LibraryItemType): UseMutationResult<string, Error, string> {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (docId: string) => duplicateLibraryItem(type, docId),
    onSuccess: () => {
      const uid = user?.uid || 'guest';
      void invalidateUserLibraryAfterMutation(queryClient, type, uid);
    },
  });
}

// Named exports for backward compatibility
export const useDeletePower = () => useDeleteLibraryItem('powers');
export const useDeleteTechnique = () => useDeleteLibraryItem('techniques');
export const useDeleteEmpoweredTechnique = () => useDeleteLibraryItem('empowered-techniques');
export const useDeleteItem = () => useDeleteLibraryItem('items');
export const useDeleteCreature = () => useDeleteLibraryItem('creatures');

export const useDuplicatePower = () => useDuplicateLibraryItem('powers');
export const useDuplicateTechnique = () => useDuplicateLibraryItem('techniques');
export const useDuplicateEmpoweredTechnique = () => useDuplicateLibraryItem('empowered-techniques');
export const useDuplicateItem = () => useDuplicateLibraryItem('items');
export const useDuplicateCreature = () => useDuplicateLibraryItem('creatures');
