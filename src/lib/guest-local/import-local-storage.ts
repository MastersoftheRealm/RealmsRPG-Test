/**
 * One-time import of legacy guest localStorage keys into the guest-local backend.
 */

import type { Character, CharacterSummary } from '@/types';
import type { Encounter, EncounterSummary } from '@/types/encounter';
import {
  IMPORT_COMPLETE_META_KEY,
  readUpdatedAtMs,
  type GuestLocalBackend,
  type GuestRecord,
} from './backend';
import { portraitBlobFromUnknown } from './portrait-urls';
import { IndexedDbBackend, runGuestImportTransaction } from './db';

const LEGACY_CHARACTER_LIST = 'realms_guest_characters';
const LEGACY_ENCOUNTER_LIST = 'realms_guest_encounters';
const LEGACY_CHARACTER_PREFIX = 'realms_character_local-';
const LEGACY_ENCOUNTER_PREFIX = 'realms_encounter_local-';

export interface LegacyImportPayload {
  characters: Character[];
  encounters: Encounter[];
  keysToDelete: string[];
}

function readJson<T>(key: string): T | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function collectLegacyKeys(): string[] {
  if (typeof localStorage === 'undefined') return [];
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (
      key === LEGACY_CHARACTER_LIST ||
      key === LEGACY_ENCOUNTER_LIST ||
      key.startsWith(LEGACY_CHARACTER_PREFIX) ||
      key.startsWith(LEGACY_ENCOUNTER_PREFIX)
    ) {
      keys.push(key);
    }
  }
  return keys;
}

function readLegacyGuestLocalStorage(): LegacyImportPayload {
  const keysToDelete = collectLegacyKeys();
  const characters: Character[] = [];
  const encounters: Encounter[] = [];
  const seenCharacters = new Set<string>();
  const seenEncounters = new Set<string>();

  const characterList = readJson<CharacterSummary[]>(LEGACY_CHARACTER_LIST);
  if (Array.isArray(characterList)) {
    for (const summary of characterList) {
      if (!summary?.id) continue;
      const full = readJson<Character>(`realms_character_${summary.id}`);
      if (full && typeof full.id === 'string') {
        characters.push(full);
        seenCharacters.add(full.id);
      }
    }
  }

  if (typeof localStorage !== 'undefined') {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (
        !key?.startsWith(LEGACY_CHARACTER_PREFIX) ||
        seenCharacters.has(key.slice('realms_character_'.length))
      ) {
        continue;
      }
      const full = readJson<Character>(key);
      if (full && typeof full.id === 'string') {
        characters.push(full);
        seenCharacters.add(full.id);
      }
    }
  }

  const encounterList = readJson<EncounterSummary[]>(LEGACY_ENCOUNTER_LIST);
  if (Array.isArray(encounterList)) {
    for (const summary of encounterList) {
      if (!summary?.id) continue;
      const full = readJson<Encounter>(`realms_encounter_${summary.id}`);
      if (full && typeof full.id === 'string') {
        encounters.push(full);
        seenEncounters.add(full.id);
      }
    }
  }

  if (typeof localStorage !== 'undefined') {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (
        !key?.startsWith(LEGACY_ENCOUNTER_PREFIX) ||
        seenEncounters.has(key.slice('realms_encounter_'.length))
      ) {
        continue;
      }
      const full = readJson<Encounter>(key);
      if (full && typeof full.id === 'string') {
        encounters.push(full);
        seenEncounters.add(full.id);
      }
    }
  }

  return { characters, encounters, keysToDelete };
}

function deleteLegacyGuestLocalStorageKeys(keys: string[]): void {
  if (typeof localStorage === 'undefined') return;
  for (const key of keys) {
    try {
      localStorage.removeItem(key);
    } catch {
      // best effort after a successful import commit
    }
  }
}

function stripPortrait(character: Character): GuestRecord {
  const { portrait: _portrait, ...rest } = character;
  void _portrait;
  return rest as unknown as GuestRecord;
}

function tryLegacyPortraitBlob(portrait: unknown, characterId: string): Blob | null {
  try {
    return portraitBlobFromUnknown(portrait);
  } catch (err) {
    console.warn('Skipping malformed or oversized legacy guest portrait', characterId, err);
    return null;
  }
}

async function mergeImportedRow(
  backend: GuestLocalBackend,
  kind: 'character' | 'encounter',
  incoming: GuestRecord,
): Promise<void> {
  const existing = await backend.get(kind, incoming.id);
  if (existing && readUpdatedAtMs(existing.updatedAt) > readUpdatedAtMs(incoming.updatedAt)) {
    return;
  }
  await backend.put(kind, incoming);
}

export async function importLegacyGuestLocalStorage(backend: GuestLocalBackend): Promise<void> {
  const marker = await backend.getMeta(IMPORT_COMPLETE_META_KEY);
  if (marker) return;

  const payload = readLegacyGuestLocalStorage();

  if (backend instanceof IndexedDbBackend) {
    const existingCharacters = await backend.list('character');
    const existingEncounters = await backend.list('encounter');
    const characterById = new Map(existingCharacters.map((row) => [row.id, row]));
    const encounterById = new Map(existingEncounters.map((row) => [row.id, row]));

    await runGuestImportTransaction(({ records, portraits, meta }) => {
      for (const character of payload.characters) {
        const incoming = stripPortrait(character);
        const existing = characterById.get(character.id);
        if (existing && readUpdatedAtMs(existing.updatedAt) > readUpdatedAtMs(incoming.updatedAt)) {
          continue;
        }
        records.put(incoming, `character:${character.id}`);
        const blob = tryLegacyPortraitBlob(character.portrait, character.id);
        if (blob) portraits.put(blob, character.id);
      }
      for (const encounter of payload.encounters) {
        const incoming = encounter as unknown as GuestRecord;
        const existing = encounterById.get(encounter.id);
        if (existing && readUpdatedAtMs(existing.updatedAt) > readUpdatedAtMs(incoming.updatedAt)) {
          continue;
        }
        records.put(incoming, `encounter:${encounter.id}`);
      }
      meta.put(true, IMPORT_COMPLETE_META_KEY);
    });
    deleteLegacyGuestLocalStorageKeys(payload.keysToDelete);
    return;
  }

  for (const character of payload.characters) {
    await mergeImportedRow(backend, 'character', stripPortrait(character));
    const blob = tryLegacyPortraitBlob(character.portrait, character.id);
    if (blob) await backend.putPortrait(character.id, blob);
  }
  for (const encounter of payload.encounters) {
    await mergeImportedRow(backend, 'encounter', encounter as unknown as GuestRecord);
  }
  await backend.putMeta(IMPORT_COMPLETE_META_KEY, true);
  deleteLegacyGuestLocalStorageKeys(payload.keysToDelete);
}
