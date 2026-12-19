/**
 * Character Service
 * ==================
 * Client-side API calls for character data. Uses /api/characters (Supabase).
 */

import type { Character, CharacterSummary } from '@/types';
import type { UserCreature, UserItem, UserPower, UserTechnique } from '@/hooks/use-user-library';
import type { CharacterViewEnrichment } from '@/lib/character-view-enrichment';
import { apiFetch, apiFetchOrNull, isConflictError } from '@/lib/api-client';
import { characterLockToken } from '@/lib/character/dirty-patch';
import { attachRelationalInventoryPatchToDirty } from '@/lib/character/inventory-patch';
import {
  enqueueCharacterSave,
  rememberCharacterLockToken,
  resolveCharacterLockToken,
} from '@/lib/character/save-lock';
import { isGuestCharacterId } from '@/lib/guest-local/ids';
import {
  duplicateGuestCharacterRecord,
  guestLocalGet,
  guestLocalRemove,
  saveGuestCharacterRecord,
} from '@/lib/guest-local';

const API_BASE = '/api/characters';

/** Owner's library items returned when viewing another user's character (read-only enrichment). */
export interface LibraryForView {
  powers: UserPower[];
  techniques: UserTechnique[];
  items: UserItem[];
  creatures: UserCreature[];
}

export interface GetCharacterResult {
  character: Character | null;
  libraryForView?: LibraryForView | undefined;
  enrichment?: CharacterViewEnrichment | undefined;
}

export function wrapCharacterSheetArmorObject(character: Character): Character {
  const armor = character.equipment?.armor;
  if (!armor || typeof armor !== 'object' || Array.isArray(armor)) return character;
  return {
    ...character,
    equipment: {
      ...character.equipment,
      armor: [armor],
    },
  };
}

/**
 * Get all characters for the current user.
 */
export async function getCharacters(): Promise<CharacterSummary[]> {
  return apiFetch<CharacterSummary[]>(API_BASE);
}

/**
 * Get a single character by ID.
 * When viewing another user's character (public/campaign), includes libraryForView for read-only enrichment.
 */
export async function getCharacter(characterId: string): Promise<GetCharacterResult> {
  if (!characterId?.trim()) {
    throw new Error('Invalid character ID');
  }

  if (isGuestCharacterId(characterId)) {
    const guest = await guestLocalGet<Character>('character', characterId.trim());
    return { character: guest ? wrapCharacterSheetArmorObject(guest) : guest };
  }

  const data = await apiFetchOrNull<GetCharacterResult | Character>(
    `${API_BASE}/${encodeURIComponent(characterId.trim())}`,
    { cache: 'no-store' },
  );

  if (data === null) return { character: null };

  if (data && typeof data === 'object' && 'character' in data) {
    const wrapped = data as GetCharacterResult;
    if (wrapped.character?.id) {
      rememberCharacterLockToken(wrapped.character.id, wrapped.character.updatedAt);
    }
    return {
      character: wrapped.character
        ? wrapCharacterSheetArmorObject(wrapped.character)
        : wrapped.character,
      libraryForView: wrapped.libraryForView,
      enrichment: wrapped.enrichment,
    };
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const character = data as Character;
    if (character.id) rememberCharacterLockToken(character.id, character.updatedAt);
    return { character: wrapCharacterSheetArmorObject(character) };
  }
  const character = data as Character;
  return { character: character ? wrapCharacterSheetArmorObject(character) : character };
}

/**
 * Save a character (update). Send a dirty-key subset plus optional `updatedAt`
 * (the token from GET / last PATCH, upgraded from the in-memory lock). Stale
 * `updatedAt` → 409; refetch and retry via `saveCharacterWithConflictRetry`
 * (ADR-0013). Same-id PATCHes are queued (TASK-786). `skipLock` is for
 * encounter HP LWW (resource sync).
 */
export async function saveCharacter(
  characterId: string,
  data: Partial<Character>,
  options: {
    updatedAt?: string | Date | null | undefined;
    skipLock?: boolean | undefined;
    enqueue?: boolean | undefined;
    /** Autosave baseline for item-level inventory CAS. Required when dirty includes equipment. */
    inventorySaveBaseline?: Record<string, unknown> | null | undefined;
  } = {},
): Promise<
  | { ok: false }
  | {
      ok: true;
      updatedAt?: string | undefined;
      inventoryPatchResult?: {
        createdRows?: Array<{ inventoryRowId: string; bucket: string; position: number }>;
      };
    }
> {
  if (!characterId?.trim()) {
    throw new Error('Invalid character ID');
  }

  const id = characterId.trim();
  if (isGuestCharacterId(id)) {
    const saved = await saveGuestCharacterRecord(id, data);
    if (!saved) return { ok: false };
    const updatedAt =
      typeof saved.updatedAt === 'string' ? saved.updatedAt : new Date().toISOString();
    rememberCharacterLockToken(id, updatedAt);
    return { ok: true as const, updatedAt };
  }

  const run = async () => {
    const body: Record<string, unknown> = { ...data };
    attachRelationalInventoryPatchToDirty(body, options.inventorySaveBaseline ?? {});
    const lock = options.skipLock
      ? undefined
      : resolveCharacterLockToken(id, options.updatedAt ?? data.updatedAt);
    if (lock) body.updatedAt = lock;
    else delete body.updatedAt;

    const result = await apiFetch<{
      ok: true;
      updatedAt?: string | undefined;
      inventoryPatchResult?: {
        createdRows?: Array<{ inventoryRowId: string; bucket: string; position: number }>;
      };
    }>(`${API_BASE}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    if (result.updatedAt) rememberCharacterLockToken(id, result.updatedAt);
    return result;
  };

  return options.enqueue === false ? run() : enqueueCharacterSave(id, run);
}

/**
 * PATCH dirty keys; on 409 refetch, let the caller re-apply local dirty keys, retry once.
 * `applied` is the body that actually persisted (original dirty, or the 409 retry dirty).
 */
export async function saveCharacterWithConflictRetry(
  characterId: string,
  dirty: Partial<Character>,
  options: {
    updatedAt?: string | Date | null | undefined;
    inventorySaveBaseline?: Record<string, unknown> | null | undefined;
    mergeOnConflict: (remote: Character) => {
      dirty: Partial<Character>;
      updatedAt?: string | Date | null | undefined;
      inventorySaveBaseline?: Record<string, unknown> | null | undefined;
    };
  },
): Promise<
  | { ok: false }
  | {
      ok: true;
      updatedAt?: string | undefined;
      applied: Partial<Character>;
      conflictRetried?: boolean | undefined;
      inventoryPatchResult?: {
        createdRows?: Array<{ inventoryRowId: string; bucket: string; position: number }>;
      };
    }
> {
  const id = characterId.trim();
  if (isGuestCharacterId(id)) {
    const saved = await saveGuestCharacterRecord(id, dirty);
    if (!saved) return { ok: false };
    const updatedAt =
      typeof saved.updatedAt === 'string' ? saved.updatedAt : new Date().toISOString();
    rememberCharacterLockToken(id, updatedAt);
    return { ok: true, updatedAt, applied: dirty, conflictRetried: false };
  }
  return enqueueCharacterSave(id, async () => {
    const buildPersistedApplied = (
      payload: Record<string, unknown>,
      inventorySaveBaseline?: Record<string, unknown> | null,
    ): Partial<Character> => {
      const body: Record<string, unknown> = { ...payload };
      attachRelationalInventoryPatchToDirty(body, inventorySaveBaseline ?? {});
      return body as Partial<Character>;
    };

    try {
      const applied = buildPersistedApplied(
        dirty as Record<string, unknown>,
        options.inventorySaveBaseline,
      );
      const result = await saveCharacter(id, applied, {
        updatedAt: options.updatedAt,
        enqueue: false,
        inventorySaveBaseline: options.inventorySaveBaseline,
      });
      if (!result.ok) throw new Error('Character not found');
      return {
        ok: true as const,
        updatedAt: result.updatedAt,
        applied,
        conflictRetried: false,
        ...(result.inventoryPatchResult
          ? { inventoryPatchResult: result.inventoryPatchResult }
          : {}),
      };
    } catch (err) {
      if (!isConflictError(err)) throw err;
      const { character: remote } = await getCharacter(id);
      if (!remote) throw err;
      const next = options.mergeOnConflict(remote);
      if (Object.keys(next.dirty).length === 0) {
        return {
          ok: true as const,
          updatedAt: characterLockToken(remote.updatedAt),
          applied: {},
        };
      }
      const applied = buildPersistedApplied(
        next.dirty as Record<string, unknown>,
        next.inventorySaveBaseline ?? (remote as unknown as Record<string, unknown>),
      );
      const retried = await saveCharacter(id, applied, {
        updatedAt: next.updatedAt,
        enqueue: false,
        inventorySaveBaseline:
          next.inventorySaveBaseline ?? (remote as unknown as Record<string, unknown>),
      });
      if (!retried.ok) throw new Error('Character not found');
      return {
        ok: true as const,
        updatedAt: retried.updatedAt,
        applied,
        conflictRetried: true,
        ...(retried.inventoryPatchResult
          ? { inventoryPatchResult: retried.inventoryPatchResult }
          : {}),
      };
    }
  });
}

/**
 * Create a new character with auto-generated ID.
 *
 * Pass the same `clientRequestId` on every retry of one save attempt: the route replays
 * the first create instead of inserting a second character when a response is lost
 * (TASK-738). Creators persist the key on the draft (`resolveClientRequestId`) so a
 * reload-then-retry still hits the same row; `resetCreator` clears it for the next character.
 */
export async function createCharacter(
  data: Partial<Character>,
  options: { clientRequestId?: string | undefined } = {},
): Promise<string> {
  const result = await apiFetch<{ id: string }>(API_BASE, {
    method: 'POST',
    body: JSON.stringify(
      options.clientRequestId ? { ...data, clientRequestId: options.clientRequestId } : data,
    ),
  });
  return result.id;
}

/**
 * Delete a character.
 */
export async function deleteCharacter(characterId: string): Promise<void> {
  if (!characterId?.trim()) {
    throw new Error('Invalid character ID');
  }

  if (isGuestCharacterId(characterId)) {
    await guestLocalRemove('character', characterId.trim());
    return;
  }

  await apiFetch<void>(`${API_BASE}/${encodeURIComponent(characterId.trim())}`, {
    method: 'DELETE',
  });
}

/**
 * Duplicate a character. The server resolves and validates `duplicateOf`
 * (404 when missing), so no wasteful client pre-fetch is needed.
 */
export async function duplicateCharacter(characterId: string): Promise<string> {
  if (!characterId?.trim()) {
    throw new Error('Invalid character ID');
  }

  if (isGuestCharacterId(characterId)) {
    return duplicateGuestCharacterRecord(characterId.trim());
  }

  const result = await apiFetch<{ id: string }>(API_BASE, {
    method: 'POST',
    body: JSON.stringify({ duplicateOf: characterId.trim() }),
  });
  return result.id;
}
