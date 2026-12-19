/**
 * Encounter Service
 * ==================
 * Client-side API calls for encounter data. Uses /api/encounters (Supabase).
 */

import { apiFetch } from '@/lib/api-client';
import { isGuestEncounterId } from '@/lib/guest-local/ids';
import { guestLocalGet, guestLocalRemove, saveGuestEncounterRecord } from '@/lib/guest-local';
import type { Encounter, EncounterSummary } from '@/types/encounter';
import { createResourceClient } from './resource-client';

const client = createResourceClient<
  Encounter,
  EncounterSummary,
  Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>,
  Partial<Omit<Encounter, 'id' | 'createdAt'>>
>('/api/encounters');

/** Get all encounters for the current user. */
export const getEncounters = (): Promise<EncounterSummary[]> => client.list();

/** Get a single encounter by ID. local- ids stay on this device, including leftover rows after sign-in. */
export const getEncounter = (encounterId: string): Promise<Encounter | null> => {
  if (isGuestEncounterId(encounterId)) {
    return guestLocalGet<Encounter>('encounter', encounterId);
  }
  return client.get(encounterId);
};

/** Create a new encounter. Returns the new encounter ID. */
export async function createEncounter(
  data: Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>,
  options: { clientRequestId?: string | undefined } = {},
): Promise<string> {
  if (!options.clientRequestId) return client.create(data);
  const result = await apiFetch<{ id: string }>('/api/encounters', {
    method: 'POST',
    body: JSON.stringify({ ...data, clientRequestId: options.clientRequestId }),
  });
  return result.id;
}

/** Body the encounter pages already send. `id` and `createdAt` stay off the PATCH. */
export function encounterAutosaveBody(
  encounter: Encounter,
): Partial<Omit<Encounter, 'id' | 'createdAt'>> {
  const { id, createdAt, ...rest } = encounter;
  void id;
  void createdAt;
  return rest;
}

/** Save (update) an existing encounter. `keepalive` lets the unload flush finish after refresh. */
const saveEncounter = (
  encounterId: string,
  data: Partial<Omit<Encounter, 'id' | 'createdAt'>>,
  options?: { keepalive?: boolean },
): Promise<void> => client.save(encounterId, data, options);

/**
 * Same guest-or-API branch as `useSaveEncounter`. Encounter play unload flush
 * calls this directly so the PATCH starts during pagehide, before the page is discarded.
 */
export function persistEncounterSave(
  encounterId: string,
  data: Partial<Omit<Encounter, 'id' | 'createdAt'>>,
  options?: { signedIn?: boolean; keepalive?: boolean },
): Promise<void> {
  if (isGuestEncounterId(encounterId)) {
    return saveGuestEncounterRecord(encounterId, data);
  }
  return saveEncounter(encounterId, data, options?.keepalive ? { keepalive: true } : undefined);
}

/** Delete an encounter. local- ids never hit the API. */
export const deleteEncounter = async (encounterId: string): Promise<void> => {
  if (isGuestEncounterId(encounterId)) {
    await guestLocalRemove('encounter', encounterId);
    return;
  }
  await client.remove(encounterId);
};
