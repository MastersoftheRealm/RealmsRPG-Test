/**
 * useEncounters Hook
 * ===================
 * React Query hooks for encounter data (Supabase persistence).
 * local- ids always use the on-device guest store, including leftover rows after sign-in.
 */

'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getEncounters,
  getEncounter,
  createEncounter,
  persistEncounterSave,
  deleteEncounter,
} from '@/services/encounter-service';
import { isGuestEncounterId } from '@/lib/guest-local/ids';
import {
  createGuestEncounterRecord,
  guestLocalGet,
  guestLocalRemove,
  listGuestEncounters,
} from '@/lib/guest-local';
import { useAuth } from './use-auth';
import type { Encounter, EncounterSummary } from '@/types/encounter';

const encounterKeys = {
  all: ['encounters'] as const,
  lists: () => [...encounterKeys.all, 'list'] as const,
  list: () => [...encounterKeys.lists()] as const,
  details: () => [...encounterKeys.all, 'detail'] as const,
  detail: (id: string) => [...encounterKeys.details(), id] as const,
};

/** List all encounters for current user, merging leftover local- rows when signed in. */
export function useEncounters() {
  const { user, initialized } = useAuth();
  return useQuery<EncounterSummary[], Error>({
    queryKey: [...encounterKeys.list(), user?.id ?? 'guest'],
    queryFn: async () => {
      const local = await listGuestEncounters();
      if (!user) return local;
      const cloud = await getEncounters();
      return local.length > 0 ? [...local, ...cloud] : cloud;
    },
    // Wait until auth resolves so a signed-in visit does not load the guest list first.
    enabled: initialized,
  });
}

/** Get a single encounter by ID (API or leftover local- guest store) */
export function useEncounter(encounterId: string | undefined) {
  const { initialized } = useAuth();
  return useQuery<Encounter | null, Error>({
    queryKey: encounterKeys.detail(encounterId || ''),
    queryFn: async () => {
      if (!encounterId) return null;
      if (isGuestEncounterId(encounterId)) {
        return guestLocalGet<Encounter>('encounter', encounterId);
      }
      return getEncounter(encounterId);
    },
    // Same gate as the list: do not fetch the guest copy before auth resolves.
    enabled: initialized && !!encounterId,
  });
}

/** Create a new encounter (API or guest local store) */
export function useCreateEncounter() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation<string, Error, Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>>({
    mutationFn: (data) => (user ? createEncounter(data) : createGuestEncounterRecord(data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: encounterKeys.lists() });
    },
  });
}

/** Save/update an existing encounter (API or guest local store) */
export function useSaveEncounter() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation<
    void,
    Error,
    { id: string; data: Partial<Omit<Encounter, 'id' | 'createdAt'>> }
  >({
    mutationFn: ({ id, data }) => persistEncounterSave(id, data, { signedIn: !!user }),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: encounterKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: encounterKeys.lists() });
    },
  });
}

/** Delete an encounter (API or guest local store). local- ids never hit the API. */
export function useDeleteEncounter() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      if (isGuestEncounterId(id)) {
        await guestLocalRemove('encounter', id);
        return;
      }
      await deleteEncounter(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: encounterKeys.lists() });
    },
  });
}
