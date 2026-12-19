import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ABILITIES } from '@/types/abilities';
import {
  installGuestLocalMemoryBackend,
  uninstallGuestLocalMemoryBackend,
} from '@/test-helpers/guest-local-memory';
import {
  createGuestCharacterRecord,
  getGuestCharacterPortraitDataUrl,
  guestLocalGet,
  listGuestCharacters,
} from '@/lib/guest-local';
import type { Character } from '@/types';

const createCharacter = vi.hoisted(() => vi.fn());
const saveCharacter = vi.hoisted(() => vi.fn());
const uploadCharacterPortraitFromDataUrl = vi.hoisted(() => vi.fn());

vi.mock('@/services/character-service', () => ({
  createCharacter: (...args: unknown[]) => createCharacter(...args),
  saveCharacter: (...args: unknown[]) => saveCharacter(...args),
}));

vi.mock('@/lib/portrait', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/portrait')>();
  return {
    ...actual,
    uploadCharacterPortraitFromDataUrl: (...args: unknown[]) =>
      uploadCharacterPortraitFromDataUrl(...args),
  };
});

vi.mock('@/lib/api-client', () => ({
  logClientError: vi.fn(),
}));

import { migrateGuestCharactersOnSignIn } from './guest-character-migration';

const MIGRATION_FLAG = 'realms_guest_characters_migrated';
const PORTRAIT_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('guest character sign-in migration (86e3jmw1m)', () => {
  beforeEach(() => {
    installGuestLocalMemoryBackend();
    createCharacter.mockReset();
    saveCharacter.mockReset();
    uploadCharacterPortraitFromDataUrl.mockReset();
  });

  afterEach(() => {
    uninstallGuestLocalMemoryBackend();
  });

  it('imports one guest character once when sign-in starts many migrations together', async () => {
    const localId = await createGuestCharacterRecord({
      name: 'S4 guest route 3',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    let resolveCreate: (id: string) => void = () => {};
    createCharacter.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveCreate = resolve;
        }),
    );

    const pending = Promise.all(Array.from({ length: 10 }, () => migrateGuestCharactersOnSignIn()));

    await vi.waitFor(() => expect(createCharacter).toHaveBeenCalledTimes(1));
    expect(createCharacter).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'S4 guest route 3' }),
      { clientRequestId: localId.slice('local-'.length) },
    );
    expect(createCharacter.mock.calls[0]?.[0]).not.toHaveProperty('id');

    resolveCreate('server-character');
    const counts = await pending;

    expect(createCharacter).toHaveBeenCalledTimes(1);
    expect(counts).toEqual(Array.from({ length: 10 }, () => 1));
    expect(await listGuestCharacters()).toHaveLength(0);
    expect(await guestLocalGet('character', localId)).toBeNull();

    createCharacter.mockClear();
    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(0);
    expect(createCharacter).not.toHaveBeenCalled();
  });

  it('creates the next guest character only after the previous create settles', async () => {
    await createGuestCharacterRecord({ name: 'First', level: 1, abilities: DEFAULT_ABILITIES });
    await createGuestCharacterRecord({ name: 'Second', level: 1, abilities: DEFAULT_ABILITIES });
    const resolvers: Array<(id: string) => void> = [];
    createCharacter.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    const pending = Promise.all([
      migrateGuestCharactersOnSignIn(),
      migrateGuestCharactersOnSignIn(),
    ]);

    await vi.waitFor(() => expect(createCharacter).toHaveBeenCalledTimes(1));

    resolvers[0]?.('server-1');
    await vi.waitFor(() => expect(createCharacter).toHaveBeenCalledTimes(2));

    resolvers[1]?.('server-2');
    await pending;
    expect(createCharacter).toHaveBeenCalledTimes(2);
    expect(await listGuestCharacters()).toHaveLength(0);
  });

  it('keeps the guest character when create fails, and a later sign-in retries that same id', async () => {
    const localId = await createGuestCharacterRecord({
      name: 'Over limit',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    const requestId = localId.slice('local-'.length);
    createCharacter.mockRejectedValueOnce(new Error('quota'));

    await expect(
      Promise.all([migrateGuestCharactersOnSignIn(), migrateGuestCharactersOnSignIn()]),
    ).resolves.toEqual([0, 0]);
    expect(createCharacter).toHaveBeenCalledTimes(1);
    expect(createCharacter).toHaveBeenCalledWith(expect.anything(), { clientRequestId: requestId });
    expect((await guestLocalGet<Character>('character', localId))?.name).toBe('Over limit');

    createCharacter.mockResolvedValueOnce('server-character');
    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(1);
    expect(createCharacter).toHaveBeenCalledTimes(2);
    expect(createCharacter.mock.calls[1]?.[1]).toEqual({ clientRequestId: requestId });
    expect(await listGuestCharacters()).toHaveLength(0);
  });

  it('keeps a portrait guest when upload rejects and retries with the same clientRequestId on a later call', async () => {
    const localId = await createGuestCharacterRecord({
      name: 'Portrait guest',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      portrait: PORTRAIT_DATA_URL,
    });
    const clientRequestId = localId.slice('local-'.length);
    createCharacter.mockResolvedValueOnce('server-created');
    uploadCharacterPortraitFromDataUrl.mockRejectedValueOnce(new Error('upload failed'));

    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(0);
    expect(createCharacter).toHaveBeenCalledTimes(1);
    expect(saveCharacter).not.toHaveBeenCalled();
    expect(await getGuestCharacterPortraitDataUrl(localId)).toMatch(/^data:image\/png;base64,/);
    expect(sessionStorage.getItem(MIGRATION_FLAG)).toBeNull();

    createCharacter.mockResolvedValueOnce('server-retry');
    uploadCharacterPortraitFromDataUrl.mockResolvedValueOnce({
      url: 'https://cdn.example/portrait.png',
    });
    saveCharacter.mockResolvedValueOnce(undefined);

    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(1);
    expect(createCharacter).toHaveBeenCalledTimes(2);
    expect(createCharacter.mock.calls[1]?.[1]).toEqual({ clientRequestId });
    expect(uploadCharacterPortraitFromDataUrl).toHaveBeenLastCalledWith(
      'server-retry',
      expect.stringMatching(/^data:image\/png;base64,/),
    );
    expect(saveCharacter).toHaveBeenCalledWith('server-retry', {
      portrait: 'https://cdn.example/portrait.png',
    });
    expect(await listGuestCharacters()).toHaveLength(0);
    expect(sessionStorage.getItem(MIGRATION_FLAG)).toBe('1');
  });

  it('keeps a portrait guest when saveCharacter rejects after upload resolves', async () => {
    const localId = await createGuestCharacterRecord({
      name: 'Portrait save fail',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      portrait: PORTRAIT_DATA_URL,
    });
    const clientRequestId = localId.slice('local-'.length);
    createCharacter.mockResolvedValueOnce('server-created');
    uploadCharacterPortraitFromDataUrl.mockResolvedValueOnce({ url: 'https://cdn.example/p.png' });
    saveCharacter.mockRejectedValueOnce(new Error('save failed'));

    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(0);
    expect(saveCharacter).toHaveBeenCalledTimes(1);
    expect(await getGuestCharacterPortraitDataUrl(localId)).toMatch(/^data:image\/png;base64,/);
    expect(sessionStorage.getItem(MIGRATION_FLAG)).toBeNull();

    createCharacter.mockResolvedValueOnce('server-retry');
    uploadCharacterPortraitFromDataUrl.mockResolvedValueOnce({ url: 'https://cdn.example/p2.png' });
    saveCharacter.mockResolvedValueOnce(undefined);

    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(1);
    expect(createCharacter.mock.calls[1]?.[1]).toEqual({ clientRequestId });
    expect(await listGuestCharacters()).toHaveLength(0);
    expect(sessionStorage.getItem(MIGRATION_FLAG)).toBe('1');
  });

  it('migrates a plain guest while a portrait guest upload failure stays for a same-session retry', async () => {
    const plainId = await createGuestCharacterRecord({
      name: 'Plain only',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    const portraitId = await createGuestCharacterRecord({
      name: 'Portrait pending',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      portrait: PORTRAIT_DATA_URL,
    });
    const portraitRequestId = portraitId.slice('local-'.length);

    createCharacter.mockResolvedValueOnce('server-portrait');
    createCharacter.mockResolvedValueOnce('server-plain');
    uploadCharacterPortraitFromDataUrl.mockRejectedValueOnce(new Error('upload failed'));

    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(1);
    expect(await getGuestCharacterPortraitDataUrl(portraitId)).toMatch(/^data:image\/png;base64,/);
    expect(await guestLocalGet('character', plainId)).toBeNull();
    expect(sessionStorage.getItem(MIGRATION_FLAG)).toBeNull();

    createCharacter.mockResolvedValueOnce('server-portrait-retry');
    uploadCharacterPortraitFromDataUrl.mockResolvedValueOnce({
      url: 'https://cdn.example/done.png',
    });
    saveCharacter.mockResolvedValueOnce(undefined);

    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(1);
    expect(createCharacter.mock.calls[2]?.[1]).toEqual({ clientRequestId: portraitRequestId });
    expect(await listGuestCharacters()).toHaveLength(0);
    expect(sessionStorage.getItem(MIGRATION_FLAG)).toBe('1');
  });

  it('does not set the migration flag while a failed create guest remains for same-tab retry', async () => {
    const successId = await createGuestCharacterRecord({
      name: 'Will migrate',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    const failId = await createGuestCharacterRecord({
      name: 'Create fails',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    const failRequestId = failId.slice('local-'.length);

    createCharacter.mockImplementation(async (payload) => {
      if (payload.name === 'Create fails') throw new Error('quota');
      return 'server-success';
    });

    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(1);
    expect((await guestLocalGet<Character>('character', failId))?.name).toBe('Create fails');
    expect(await guestLocalGet('character', successId)).toBeNull();
    expect(sessionStorage.getItem(MIGRATION_FLAG)).toBeNull();

    createCharacter.mockImplementation(async () => 'server-fail-retry');
    await expect(migrateGuestCharactersOnSignIn()).resolves.toBe(1);
    expect(createCharacter.mock.calls[2]?.[1]).toEqual({ clientRequestId: failRequestId });
    expect(await guestLocalGet('character', failId)).toBeNull();
    expect(sessionStorage.getItem(MIGRATION_FLAG)).toBe('1');
  });
});
