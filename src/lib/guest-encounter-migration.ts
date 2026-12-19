/**
 * Guest Encounter Migration
 * ==========================
 * Moves on-device guest encounters to the authenticated user's account on sign-in.
 * PR 3 deletes this migrator together with its call sites.
 */

import { logClientError } from '@/lib/api-client';
import { createEncounter } from '@/services/encounter-service';
import { guestLocalGet, guestLocalRemove, listGuestEncounters } from '@/lib/guest-local';
import { beginSingleFlight } from '@/lib/guest-migration-lock';
import type { Encounter } from '@/types/encounter';

const MIGRATION_FLAG = 'realms_guest_encounters_migrated';

const migrationSlot: { current: Promise<number> | null } = { current: null };

export async function hasGuestEncountersToMigrate(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const list = await listGuestEncounters();
  return list.length > 0;
}

/**
 * Upload guest encounters to the API and clear local copies.
 * Concurrent callers share one flight. Encounter creates have no idempotency
 * column, so this lock is what stops a second POST of the same guest encounter.
 */
export function migrateGuestEncountersOnSignIn(): Promise<number> {
  if (typeof window === 'undefined') return Promise.resolve(0);
  if (sessionStorage.getItem(MIGRATION_FLAG) === '1') return Promise.resolve(0);
  return beginSingleFlight(migrationSlot, migrateGuestEncountersOnce);
}

async function migrateGuestEncountersOnce(): Promise<number> {
  const summaries = await listGuestEncounters();
  if (summaries.length === 0) return 0;

  let migrated = 0;
  for (const summary of summaries) {
    const guest = await guestLocalGet<Encounter>('encounter', summary.id);
    if (!guest) {
      await guestLocalRemove('encounter', summary.id);
      continue;
    }
    try {
      const payload = guestEncounterToCreatePayload(guest);
      await createEncounter(payload);
      await guestLocalRemove('encounter', summary.id);
      migrated += 1;
    } catch (err) {
      // Best-effort background migrate on sign-in; user is not notified.
      logClientError(`guest-encounter-migration: failed to migrate "${summary.id}"`, err);
    }
  }

  if (migrated > 0 || (await listGuestEncounters()).length === 0) {
    sessionStorage.setItem(MIGRATION_FLAG, '1');
  }
  return migrated;
}

function guestEncounterToCreatePayload(
  guest: Encounter,
): Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'> {
  /* eslint-disable @typescript-eslint/no-unused-vars -- strip server fields for create payload */
  const { id, createdAt, updatedAt, ...rest } = guest;
  /* eslint-enable @typescript-eslint/no-unused-vars */
  return rest;
}
