import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ABILITIES } from '@/types/abilities';
import {
  installGuestLocalMemoryBackend,
  uninstallGuestLocalMemoryBackend,
} from '@/test-helpers/guest-local-memory';
import {
  createGuestCharacterRecord,
  createGuestEncounterRecord,
  duplicateGuestCharacterRecord,
  findGuestLibraryItemsByName,
  flushCachedGuestLocalDocument,
  flushGuestLocalDocument,
  guestLocal,
  guestLocalGet,
  guestLocalRemove,
  listGuestCharacters,
  saveGuestCharacterRecord,
  saveGuestLibraryDesign,
} from './store';
import { PORTRAIT_DRAFT_TOO_LARGE } from '@/lib/portrait';
import { revokeAllPortraitUrls } from './portrait-urls';
import { GUEST_FLUSH_PREFIX, IMPORT_COMPLETE_META_KEY } from './backend';
import type { Character } from '@/types';
import type { Encounter } from '@/types/encounter';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('guest-local MemoryBackend', () => {
  beforeEach(() => {
    installGuestLocalMemoryBackend();
  });

  afterEach(() => {
    uninstallGuestLocalMemoryBackend();
    revokeAllPortraitUrls();
  });

  it('rejects a failed write and does not report the character as saved', async () => {
    const backend = installGuestLocalMemoryBackend();
    backend.failNextWrite = new Error('QuotaExceededError');
    await expect(
      createGuestCharacterRecord({ name: 'Quota', level: 1, abilities: DEFAULT_ABILITIES }),
    ).rejects.toThrow('QuotaExceededError');
    expect(await listGuestCharacters()).toEqual([]);
  });

  it('retries a one-time localStorage import and keeps the newer updatedAt', async () => {
    const older = '2026-01-01T00:00:00.000Z';
    const newer = '2026-06-01T00:00:00.000Z';
    const id = 'local-import-1';
    localStorage.setItem(
      'realms_guest_characters',
      JSON.stringify([{ id, name: 'Legacy', level: 1 }]),
    );
    localStorage.setItem(
      `realms_character_${id}`,
      JSON.stringify({
        id,
        name: 'Legacy newer',
        level: 1,
        abilities: DEFAULT_ABILITIES,
        updatedAt: newer,
        createdAt: older,
      }),
    );

    const first = await guestLocalGet<Character>('character', id);
    expect(first?.name).toBe('Legacy newer');
    expect(localStorage.getItem('realms_guest_characters')).toBeNull();

    await guestLocal.put('character', {
      ...(first as unknown as Record<string, unknown>),
      id,
      name: 'Already stored',
      updatedAt: newer,
    });

    // Marker is set, so a leftover older localStorage row must not overwrite.
    localStorage.setItem(
      `realms_character_${id}`,
      JSON.stringify({
        id,
        name: 'Stale leftover',
        level: 1,
        abilities: DEFAULT_ABILITIES,
        updatedAt: older,
      }),
    );
    const again = await guestLocalGet<Character>('character', id);
    expect(again?.name).toBe('Already stored');
  });

  it('merges a retry without the import marker by keeping newer updatedAt', async () => {
    const { importLegacyGuestLocalStorage } = await import('./import-local-storage');
    const backend = installGuestLocalMemoryBackend();
    const id = 'local-merge-1';
    await backend.put('character', {
      id,
      name: 'Stored newer',
      updatedAt: '2026-06-01T00:00:00.000Z',
    });
    localStorage.setItem(
      `realms_character_${id}`,
      JSON.stringify({
        id,
        name: 'Legacy older',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );
    await importLegacyGuestLocalStorage(backend);
    expect((await backend.get('character', id))?.name).toBe('Stored newer');

    const backendRetry = installGuestLocalMemoryBackend();
    await backendRetry.put('character', {
      id,
      name: 'Stored older',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    localStorage.setItem(
      `realms_character_${id}`,
      JSON.stringify({
        id,
        name: 'Legacy newer',
        updatedAt: '2026-06-01T00:00:00.000Z',
      }),
    );
    await importLegacyGuestLocalStorage(backendRetry);
    expect((await backendRetry.get('character', id))?.name).toBe('Legacy newer');
  });

  it('caches a portrait object URL and revokes it on delete', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const id = await createGuestCharacterRecord({
      name: 'Portrait',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      portrait: TINY_PNG,
    });
    const loaded = await guestLocalGet<Character>('character', id);
    expect(loaded?.portrait?.startsWith('blob:')).toBe(true);
    const stored = await guestLocal.list('character');
    expect(JSON.stringify(stored)).not.toContain('blob:');

    await guestLocalRemove('character', id);
    expect(revoke).toHaveBeenCalled();
    expect(await guestLocalGet('character', id)).toBeNull();
    revoke.mockRestore();
  });

  it('rejects an oversized portrait instead of dropping it', async () => {
    const oversized = `data:image/png;base64,${'A'.repeat(700 * 1024)}`;
    await expect(
      createGuestCharacterRecord({
        name: 'Huge',
        level: 1,
        abilities: DEFAULT_ABILITIES,
        portrait: oversized,
      }),
    ).rejects.toThrow(PORTRAIT_DRAFT_TOO_LARGE);
  });

  it('replays a newer pagehide journal on the next get', async () => {
    const backend = installGuestLocalMemoryBackend();
    const id = 'local-journal-1';
    await backend.put('character', {
      id,
      name: 'Before flush',
      updatedAt: '2020-01-01T00:00:00.000Z',
    });
    flushGuestLocalDocument('character', {
      id,
      name: 'After flush',
      updatedAt: '2099-01-01T00:00:00.000Z',
    });
    expect(localStorage.getItem(`${GUEST_FLUSH_PREFIX}${id}`)).toBeTruthy();
    await vi.waitFor(async () => {
      expect((await backend.get('character', id))?.name).toBe('After flush');
    });

    // Simulate a reload where IndexedDB still has the pre-flush row.
    await backend.put('character', {
      id,
      name: 'Before flush',
      updatedAt: '2020-01-01T00:00:00.000Z',
    });
    localStorage.setItem(
      `${GUEST_FLUSH_PREFIX}${id}`,
      JSON.stringify({
        kind: 'character',
        document: {
          id,
          name: 'After flush',
          updatedAt: '2099-01-01T00:00:00.000Z',
        },
      }),
    );

    const replayed = await guestLocalGet<Character>('character', id);
    expect(replayed?.name).toBe('After flush');
    expect(localStorage.getItem(`${GUEST_FLUSH_PREFIX}${id}`)).toBeNull();
  });

  it('saves and reloads a guest design for ?edit=', async () => {
    const id = await saveGuestLibraryDesign('powers', { name: 'Guest Bolt', description: 'zap' });
    expect(id.startsWith('local-')).toBe(true);
    const loaded = await guestLocalGet<{ id: string; name: string }>('powers', id);
    expect(loaded?.name).toBe('Guest Bolt');
    expect(await findGuestLibraryItemsByName('powers', 'Guest Bolt')).toEqual([{ id }]);
    const listed = await guestLocal.list('powers');
    expect(listed.map((row) => row.id)).toContain(id);
  });

  it('copies a stored portrait Blob when duplicating a guest character', async () => {
    const backend = installGuestLocalMemoryBackend();
    const id = await createGuestCharacterRecord({
      name: 'Portrait source',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      portrait: TINY_PNG,
    });
    const copyId = await duplicateGuestCharacterRecord(id);
    const copyBlob = await backend.getPortrait(copyId);
    expect(copyBlob).toBeInstanceOf(Blob);
    expect(copyBlob?.size).toBeGreaterThan(0);
    const copy = await guestLocalGet<Character>('character', copyId);
    expect(copy?.portrait?.startsWith('blob:')).toBe(true);

    await guestLocalRemove('character', id);
    expect(await backend.getPortrait(id)).toBeNull();
    const copyAfterDelete = await guestLocalGet<Character>('character', copyId);
    expect(copyAfterDelete?.portrait?.startsWith('blob:')).toBe(true);
    expect(await backend.getPortrait(copyId)).toBeInstanceOf(Blob);
  });

  it('keeps a stored portrait when a flush journal omits portrait or carries a blob URL', async () => {
    const backend = installGuestLocalMemoryBackend();
    const id = await createGuestCharacterRecord({
      name: 'Portrait flush',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      portrait: TINY_PNG,
    });
    const loaded = await guestLocalGet<Character>('character', id);
    expect(loaded?.portrait?.startsWith('blob:')).toBe(true);
    expect(await backend.getPortrait(id)).toBeInstanceOf(Blob);

    flushCachedGuestLocalDocument('character', id, {
      id,
      name: 'Flushed without portrait',
      updatedAt: '2099-01-01T00:00:00.000Z',
    });
    await vi.waitFor(async () => {
      expect((await backend.get('character', id))?.name).toBe('Flushed without portrait');
    });

    await backend.put('character', {
      id,
      name: 'Portrait flush',
      updatedAt: '2020-01-01T00:00:00.000Z',
    });
    localStorage.setItem(
      `${GUEST_FLUSH_PREFIX}${id}`,
      JSON.stringify({
        kind: 'character',
        document: {
          id,
          name: 'Replayed without portrait',
          updatedAt: '2099-01-01T00:00:00.000Z',
        },
      }),
    );
    const replayed = await guestLocalGet<Character>('character', id);
    expect(replayed?.name).toBe('Replayed without portrait');
    expect(replayed?.portrait?.startsWith('blob:')).toBe(true);
    expect(await backend.getPortrait(id)).toBeInstanceOf(Blob);

    await saveGuestCharacterRecord(id, { portrait: replayed?.portrait, name: 'Saved blob URL' });
    const afterBlobSave = await guestLocalGet<Character>('character', id);
    expect(afterBlobSave?.name).toBe('Saved blob URL');
    expect(afterBlobSave?.portrait?.startsWith('blob:')).toBe(true);
    expect(await backend.getPortrait(id)).toBeInstanceOf(Blob);

    localStorage.setItem(
      `${GUEST_FLUSH_PREFIX}${id}`,
      JSON.stringify({
        kind: 'character',
        document: {
          id,
          name: 'Replayed blob URL',
          portrait: afterBlobSave?.portrait,
          updatedAt: '2100-01-01T00:00:00.000Z',
        },
      }),
    );
    const blobReplay = await guestLocalGet<Character>('character', id);
    expect(blobReplay?.name).toBe('Replayed blob URL');
    expect(blobReplay?.portrait?.startsWith('blob:')).toBe(true);
    expect(await backend.getPortrait(id)).toBeInstanceOf(Blob);
  });

  it('quarantines a malformed legacy portrait and still completes import', async () => {
    const backend = installGuestLocalMemoryBackend();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const badId = 'local-bad-portrait';
    const goodId = 'local-good-portrait';
    localStorage.setItem(
      'realms_guest_characters',
      JSON.stringify([
        { id: badId, name: 'Bad portrait', level: 1 },
        { id: goodId, name: 'Good portrait', level: 1 },
      ]),
    );
    localStorage.setItem(
      `realms_character_${badId}`,
      JSON.stringify({
        id: badId,
        name: 'Bad portrait',
        level: 1,
        abilities: DEFAULT_ABILITIES,
        portrait: 'data:image/png',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );
    localStorage.setItem(
      `realms_character_${goodId}`,
      JSON.stringify({
        id: goodId,
        name: 'Good portrait',
        level: 1,
        abilities: DEFAULT_ABILITIES,
        portrait: TINY_PNG,
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const listed = await listGuestCharacters();
    expect(listed.map((row) => row.id).sort()).toEqual([badId, goodId].sort());
    expect(await backend.getMeta(IMPORT_COMPLETE_META_KEY)).toBe(true);
    expect(await backend.getPortrait(badId)).toBeNull();
    expect(await backend.getPortrait(goodId)).toBeInstanceOf(Blob);
    expect((await guestLocalGet<Character>('character', badId))?.name).toBe('Bad portrait');
    expect(
      (await guestLocalGet<Character>('character', goodId))?.portrait?.startsWith('blob:'),
    ).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('deletes the stored portrait Blob when portrait is explicitly null or empty', async () => {
    const backend = installGuestLocalMemoryBackend();
    const id = await createGuestCharacterRecord({
      name: 'Clear portrait',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      portrait: TINY_PNG,
    });
    expect(await backend.getPortrait(id)).toBeInstanceOf(Blob);

    await saveGuestCharacterRecord(id, { portrait: null as unknown as string });
    expect(await backend.getPortrait(id)).toBeNull();

    await saveGuestCharacterRecord(id, { portrait: TINY_PNG });
    expect(await backend.getPortrait(id)).toBeInstanceOf(Blob);
    await saveGuestCharacterRecord(id, { portrait: '' });
    expect(await backend.getPortrait(id)).toBeNull();
  });

  it('lists leftover local encounters for later signed-in merge', async () => {
    const id = await createGuestEncounterRecord({
      name: 'Leftover fight',
      type: 'combat',
      status: 'preparing',
      combatants: [],
      round: 0,
      currentTurnIndex: 0,
      isActive: false,
      applySurprise: false,
    } as Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>);
    const listed = await guestLocal.list('encounter');
    expect(listed.some((row) => row.id === id)).toBe(true);
    const loaded = await guestLocalGet<Encounter>('encounter', id);
    expect(loaded?.name).toBe('Leftover fight');
    await guestLocal.put('encounter', {
      ...(loaded as unknown as Record<string, unknown>),
      id,
      name: 'Renamed leftover',
    });
    expect((await guestLocalGet<Encounter>('encounter', id))?.name).toBe('Renamed leftover');
    await guestLocalRemove('encounter', id);
    expect(await guestLocalGet('encounter', id)).toBeNull();
  });
});
