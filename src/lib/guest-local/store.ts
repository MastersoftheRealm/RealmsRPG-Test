/**
 * Public async guest-local store. Picks IndexedDB, then localStorage, then memory.
 */

import type { Character, CharacterSummary } from '@/types';
import type { Encounter, EncounterSummary } from '@/types/encounter';
import {
  BACKEND_WARNING_META_KEY,
  GUEST_STORAGE_BLOCKED_MESSAGE,
  GUEST_TAB_BLOCKED_MESSAGE,
  type GuestKind,
  type GuestLocalBackend,
  type GuestRecord,
} from './backend';
import { IndexedDbBackend, isIndexedDbAvailable, openGuestIndexedDb } from './db';
import { LocalStorageBackend, probeLocalStorageWritable } from './local-storage-backend';
import { MemoryBackend } from './memory-backend';
import { importLegacyGuestLocalStorage } from './import-local-storage';
import {
  deleteGuestFlushJournal,
  journalIsNewer,
  readGuestFlushJournal,
  writeGuestFlushJournal,
} from './flush';
import {
  blobToDataUrl,
  isBlobPortraitUrl,
  portraitBlobFromUnknown,
  rememberPortraitUrl,
  replacePortraitUrl,
  revokePortraitUrl,
} from './portrait-urls';
import {
  asCharacter,
  asEncounter,
  buildNewGuestCharacter,
  buildNewGuestEncounter,
  characterSummaryFromRecord,
  encounterSummaryFromRecord,
  mergeGuestCharacterSave,
  mergeGuestEncounterSave,
} from './documents';
import { createGuestLocalId, isGuestLocalId } from './ids';

const TEST_BACKEND_KEY = '__REALMS_GUEST_LOCAL_BACKEND__';

type GuestLocalGlobal = typeof globalThis & {
  [TEST_BACKEND_KEY]?: GuestLocalBackend | null;
};

let resolvedBackend: GuestLocalBackend | null = null;
let resolvePromise: Promise<GuestLocalBackend> | null = null;
let importPromise: Promise<void> | null = null;
let memoryFallback = false;
let storageListenerBound = false;
const documentCache = new Map<string, GuestRecord>();

function cacheKey(kind: GuestKind, id: string): string {
  return `${kind}:${id}`;
}

function injectedBackend(): GuestLocalBackend | null {
  return (globalThis as GuestLocalGlobal)[TEST_BACKEND_KEY] ?? null;
}

function isDeniedStorageError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  return name === 'SecurityError' || name === 'UnknownError';
}

async function pickBackend(): Promise<GuestLocalBackend> {
  const injected = injectedBackend();
  if (injected) return injected;

  if (isIndexedDbAvailable()) {
    try {
      await openGuestIndexedDb();
      return new IndexedDbBackend();
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Another tab')) throw err;
      if (!isDeniedStorageError(err) && isIndexedDbAvailable()) {
        // Unknown open failures still fall through to localStorage.
      }
    }
  }

  try {
    probeLocalStorageWritable();
    return new LocalStorageBackend();
  } catch {
    memoryFallback = true;
    return new MemoryBackend();
  }
}

async function backend(): Promise<GuestLocalBackend> {
  const injected = injectedBackend();
  if (injected && resolvedBackend !== injected) {
    resolvedBackend = injected;
    resolvePromise = Promise.resolve(injected);
    importPromise = null;
    memoryFallback = false;
    documentCache.clear();
  }
  if (resolvedBackend) return resolvedBackend;
  if (!resolvePromise) {
    resolvePromise = pickBackend().then(
      (picked) => {
        resolvedBackend = picked;
        return picked;
      },
      (err) => {
        resolvePromise = null;
        throw err;
      },
    );
  }
  return resolvePromise;
}

function bindStorageListener(): void {
  if (storageListenerBound || typeof window === 'undefined') return;
  if (typeof window.addEventListener !== 'function') return;
  storageListenerBound = true;
  window.addEventListener('storage', (event) => {
    if (!event.key || !event.key.startsWith('realms_guest_flush:')) return;
    const id = event.key.slice('realms_guest_flush:'.length);
    documentCache.delete(cacheKey('character', id));
    documentCache.delete(cacheKey('encounter', id));
  });
}

async function ensureReady(): Promise<GuestLocalBackend> {
  bindStorageListener();
  const picked = await backend();
  if (!importPromise) {
    importPromise = importLegacyGuestLocalStorage(picked).catch((err) => {
      importPromise = null;
      throw err;
    });
  }
  await importPromise;
  if (memoryFallback) {
    await picked.putMeta(BACKEND_WARNING_META_KEY, GUEST_STORAGE_BLOCKED_MESSAGE);
  }
  return picked;
}

async function attachCharacterPortrait(character: Character): Promise<Character> {
  const picked = await backend();
  const blob = await picked.getPortrait(character.id);
  if (!blob) {
    if (isBlobPortraitUrl(character.portrait)) {
      const { portrait: _portrait, ...rest } = character;
      void _portrait;
      return rest as Character;
    }
    return character;
  }
  const url = rememberPortraitUrl(character.id, blob);
  return { ...character, portrait: url };
}

function stripPortraitField(character: Character): GuestRecord {
  const { portrait: _portrait, ...rest } = character;
  void _portrait;
  return rest as unknown as GuestRecord;
}

function isExplicitPortraitClear(portrait: unknown): boolean {
  return portrait === null || portrait === '';
}

async function persistCharacterPortrait(
  picked: GuestLocalBackend,
  character: Character,
): Promise<GuestRecord> {
  const portrait = character.portrait as unknown;
  if (isExplicitPortraitClear(portrait)) {
    await picked.removePortrait(character.id);
    revokePortraitUrl(character.id);
    return stripPortraitField(character);
  }
  // undefined / omitted portrait, or a hydrated blob: URL, must keep the stored Blob.
  if (typeof portrait !== 'string' || isBlobPortraitUrl(portrait)) {
    return stripPortraitField(character);
  }
  if (portrait.startsWith('data:')) {
    const blob = portraitBlobFromUnknown(portrait);
    if (blob) {
      await picked.putPortrait(character.id, blob);
      replacePortraitUrl(character.id, blob);
    }
    return stripPortraitField(character);
  }
  const { portrait: kept, ...rest } = character;
  return { ...(rest as unknown as GuestRecord), portrait: kept };
}

async function replayJournalIfNewer(
  picked: GuestLocalBackend,
  kind: GuestKind,
  id: string,
  stored: GuestRecord | null,
): Promise<GuestRecord | null> {
  const journal = readGuestFlushJournal(id);
  if (!journal || journal.kind !== kind) return stored;
  if (!journalIsNewer(journal.document, stored)) {
    deleteGuestFlushJournal(id);
    return stored;
  }
  if (kind === 'character') {
    const character = journal.document as unknown as Character;
    const record = await persistCharacterPortrait(picked, character);
    await picked.put('character', record);
    documentCache.set(cacheKey('character', id), record);
    deleteGuestFlushJournal(id);
    return record;
  }
  await picked.put(kind, journal.document);
  documentCache.set(cacheKey(kind, id), journal.document);
  deleteGuestFlushJournal(id);
  return journal.document;
}

async function guestLocalList(kind: GuestKind): Promise<GuestRecord[]> {
  const picked = await ensureReady();
  const rows = await picked.list(kind);
  const byId = new Map(rows.map((row) => [row.id, row]));
  if (typeof localStorage !== 'undefined') {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key?.startsWith('realms_guest_flush:')) continue;
      const id = key.slice('realms_guest_flush:'.length);
      const replayed = await replayJournalIfNewer(picked, kind, id, byId.get(id) ?? null);
      if (replayed) byId.set(id, replayed);
    }
  }
  return [...byId.values()];
}

export async function guestLocalGet<T>(kind: GuestKind, id: string): Promise<T | null> {
  if (!id) return null;
  const picked = await ensureReady();
  const stored = await picked.get(kind, id);
  const replayed = await replayJournalIfNewer(picked, kind, id, stored);
  if (!replayed) return null;
  documentCache.set(cacheKey(kind, id), replayed);
  if (kind === 'character') {
    const character = asCharacter(replayed);
    if (!character) return null;
    return (await attachCharacterPortrait(character)) as T;
  }
  return replayed as T;
}

export async function guestLocalPut(kind: GuestKind, record: GuestRecord): Promise<void> {
  if (typeof record.id !== 'string' || !record.id) {
    throw new Error('Guest record is missing id');
  }
  const picked = await ensureReady();
  const withStamp: GuestRecord = {
    ...record,
    updatedAt:
      typeof record.updatedAt === 'string' || record.updatedAt instanceof Date
        ? record.updatedAt
        : new Date().toISOString(),
  };
  if (kind === 'character') {
    const stored = await persistCharacterPortrait(picked, withStamp as unknown as Character);
    await picked.put('character', stored);
    documentCache.set(cacheKey('character', record.id), stored);
    deleteGuestFlushJournal(record.id);
    return;
  }
  await picked.put(kind, withStamp);
  documentCache.set(cacheKey(kind, record.id), withStamp);
  deleteGuestFlushJournal(record.id);
}

export async function guestLocalRemove(kind: GuestKind, id: string): Promise<void> {
  const picked = await ensureReady();
  await picked.remove(kind, id);
  documentCache.delete(cacheKey(kind, id));
  deleteGuestFlushJournal(id);
  if (kind === 'character') revokePortraitUrl(id);
}

export async function listGuestCharacters(): Promise<CharacterSummary[]> {
  const rows = await guestLocalList('character');
  const summaries: CharacterSummary[] = [];
  for (const row of rows) {
    const character = asCharacter(row);
    if (!character) continue;
    const withPortrait = await attachCharacterPortrait(character);
    summaries.push(characterSummaryFromRecord(withPortrait, withPortrait.portrait));
  }
  return summaries;
}

export async function listGuestEncounters(): Promise<EncounterSummary[]> {
  const rows = await guestLocalList('encounter');
  return rows
    .map((row) => asEncounter(row))
    .filter((row): row is Encounter => row !== null)
    .map(encounterSummaryFromRecord);
}

export async function createGuestCharacterRecord(data: Partial<Character>): Promise<string> {
  const character = buildNewGuestCharacter(data);
  await guestLocalPut('character', character as unknown as GuestRecord);
  return character.id;
}

export async function saveGuestCharacterRecord(
  id: string,
  data: Partial<Omit<Character, 'id' | 'createdAt'>>,
): Promise<Character | null> {
  if (!isGuestLocalId(id)) return null;
  const existing = await guestLocalGet<Character>('character', id);
  if (!existing) return null;
  const merged = mergeGuestCharacterSave(existing, data);
  await guestLocalPut('character', merged as unknown as GuestRecord);
  return merged;
}

export async function duplicateGuestCharacterRecord(id: string): Promise<string> {
  const existing = await guestLocalGet<Character>('character', id);
  if (!existing) throw new Error('Character not found');
  const picked = await ensureReady();
  const sourcePortrait = await picked.getPortrait(id);
  const newId = await createGuestCharacterRecord({
    ...existing,
    name: `${existing.name} (Copy)`,
  });
  if (sourcePortrait) {
    await picked.putPortrait(newId, sourcePortrait);
    replacePortraitUrl(newId, sourcePortrait);
  }
  return newId;
}

export async function createGuestEncounterRecord(
  data: Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const encounter = buildNewGuestEncounter(data);
  await guestLocalPut('encounter', encounter as unknown as GuestRecord);
  return encounter.id;
}

export async function saveGuestEncounterRecord(
  id: string,
  data: Partial<Omit<Encounter, 'id' | 'createdAt'>>,
): Promise<void> {
  if (!isGuestLocalId(id)) return;
  const existing = await guestLocalGet<Encounter>('encounter', id);
  if (!existing) return;
  const merged = mergeGuestEncounterSave(existing, data);
  await guestLocalPut('encounter', merged as unknown as GuestRecord);
}

export async function getGuestCharacterPortraitDataUrl(id: string): Promise<string | null> {
  const picked = await ensureReady();
  const blob = await picked.getPortrait(id);
  if (blob) return blobToDataUrl(blob);
  const character = await guestLocalGet<Character>('character', id);
  const portrait = character?.portrait;
  if (typeof portrait === 'string' && portrait.startsWith('data:')) return portrait;
  return null;
}

export function flushGuestLocalDocument(kind: GuestKind, document: GuestRecord): void {
  if (!isGuestLocalId(document.id)) return;
  const stamped: GuestRecord = {
    ...document,
    updatedAt: new Date().toISOString(),
  };
  writeGuestFlushJournal(kind, stamped);
  void guestLocalPut(kind, stamped);
}

export function flushCachedGuestLocalDocument(
  kind: GuestKind,
  id: string,
  patch?: GuestRecord,
): void {
  const cached = documentCache.get(cacheKey(kind, id));
  if (!cached && !patch) return;
  const document = { ...(cached ?? { id }), ...(patch ?? {}), id } as GuestRecord;
  flushGuestLocalDocument(kind, document);
}

export async function guestLocalStorageWarning(): Promise<string | null> {
  try {
    const picked = await ensureReady();
    const warning = await picked.getMeta(BACKEND_WARNING_META_KEY);
    if (typeof warning === 'string' && warning) return warning;
    return memoryFallback ? GUEST_STORAGE_BLOCKED_MESSAGE : null;
  } catch (err) {
    if (err instanceof Error && err.message === GUEST_TAB_BLOCKED_MESSAGE) {
      return GUEST_TAB_BLOCKED_MESSAGE;
    }
    throw err;
  }
}

export async function saveGuestLibraryDesign(
  kind: GuestKind,
  data: Record<string, unknown>,
  existingId?: string,
): Promise<string> {
  const id = existingId && isGuestLocalId(existingId) ? existingId : createGuestLocalId();
  const now = new Date().toISOString();
  const createdAt = typeof data.createdAt === 'string' && data.createdAt ? data.createdAt : now;
  await guestLocalPut(kind, {
    ...data,
    id,
    docId: id,
    name: typeof data.name === 'string' ? data.name : '',
    createdAt,
    updatedAt: now,
  });
  return id;
}

export async function findGuestLibraryItemsByName(
  kind: GuestKind,
  name: string,
): Promise<Array<{ id: string }>> {
  const needle = name.trim().toLowerCase();
  if (!needle) return [];
  const rows = await guestLocalList(kind);
  return rows
    .filter(
      (row) =>
        String(row.name ?? '')
          .trim()
          .toLowerCase() === needle,
    )
    .map((row) => ({ id: row.id }));
}

export const guestLocal = {
  list: guestLocalList,
  get: guestLocalGet,
  put: guestLocalPut,
  remove: guestLocalRemove,
};
