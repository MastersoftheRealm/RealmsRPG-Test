/**
 * Guest Character Migration
 * ==========================
 * Moves on-device guest characters to the authenticated user's account on sign-in.
 * PR 3 deletes this migrator together with its call sites.
 */

import { logClientError } from '@/lib/api-client';
import { isClientRequestId } from '@/lib/character-save';
import { createCharacter, saveCharacter } from '@/services/character-service';
import { uploadCharacterPortraitFromDataUrl } from '@/lib/portrait';
import {
  getGuestCharacterPortraitDataUrl,
  guestLocalGet,
  guestLocalRemove,
  listGuestCharacters,
} from '@/lib/guest-local';
import { localUuid } from '@/lib/guest-local/ids';
import { beginSingleFlight } from '@/lib/guest-migration-lock';
import type { Character } from '@/types';

const MIGRATION_FLAG = 'realms_guest_characters_migrated';

const migrationSlot: { current: Promise<number> | null } = { current: null };

export async function hasGuestCharactersToMigrate(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const list = await listGuestCharacters();
  return list.length > 0;
}

/**
 * Upload guest characters to the API and clear local copies.
 * Concurrent callers (every `useAuth` listener, plus the login page) share one flight.
 */
export function migrateGuestCharactersOnSignIn(): Promise<number> {
  if (typeof window === 'undefined') return Promise.resolve(0);
  if (sessionStorage.getItem(MIGRATION_FLAG) === '1') return Promise.resolve(0);
  return beginSingleFlight(migrationSlot, migrateGuestCharactersOnce);
}

function clientRequestIdForGuest(localId: string): string | undefined {
  const raw = localUuid(localId);
  return raw && isClientRequestId(raw) ? raw : undefined;
}

async function migrateGuestCharactersOnce(): Promise<number> {
  const summaries = await listGuestCharacters();
  if (summaries.length === 0) return 0;

  let migrated = 0;
  for (const summary of summaries) {
    const guest = await guestLocalGet<Character>('character', summary.id);
    if (!guest) {
      await guestLocalRemove('character', summary.id);
      continue;
    }
    try {
      const portraitDataUrl = await getGuestCharacterPortraitDataUrl(guest.id);
      const payload = guestCharacterToCreatePayload(guest);
      const clientRequestId = clientRequestIdForGuest(guest.id);
      const newId = await createCharacter(payload, clientRequestId ? { clientRequestId } : {});
      if (portraitDataUrl) {
        const { url } = await uploadCharacterPortraitFromDataUrl(newId, portraitDataUrl);
        await saveCharacter(newId, { portrait: url });
      }
      await guestLocalRemove('character', summary.id);
      migrated += 1;
    } catch (err) {
      logClientError(`guest-character-migration: failed to migrate "${summary.id}"`, err);
    }
  }

  if ((await listGuestCharacters()).length === 0) {
    sessionStorage.setItem(MIGRATION_FLAG, '1');
  }
  return migrated;
}

function guestCharacterToCreatePayload(guest: Character): Partial<Character> {
  const rest: Partial<Character> = { ...guest };
  delete rest.id;
  delete rest.createdAt;
  delete rest.updatedAt;
  delete rest.userId;
  delete rest.portrait;
  return rest;
}
