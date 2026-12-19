import { describe, expect, it } from 'vitest';
import {
  createGuestLocalId,
  isGuestCharacterId,
  isGuestEncounterId,
  isGuestLocalId,
  localUuid,
} from './ids';

describe('guest-local ids (SSR-safe)', () => {
  it('imports without window, localStorage, or indexedDB', async () => {
    const originalWindow = globalThis.window;
    const originalIndexedDb = globalThis.indexedDB;
    const originalStorage = globalThis.localStorage;
    // @ts-expect-error -- SSR simulation
    delete globalThis.window;
    // @ts-expect-error -- SSR simulation
    delete globalThis.indexedDB;
    // @ts-expect-error -- SSR simulation
    delete globalThis.localStorage;

    const ids = await import('./ids');
    expect(ids.isGuestCharacterId('local-abc')).toBe(true);
    expect(ids.isGuestEncounterId('cloud-1')).toBe(false);
    expect(ids.localUuid('local-abc')).toBe('abc');

    if (originalWindow) globalThis.window = originalWindow;
    if (originalIndexedDb) globalThis.indexedDB = originalIndexedDb;
    if (originalStorage) globalThis.localStorage = originalStorage;
  });

  it('recognizes local- prefixes and mints a local id', () => {
    expect(isGuestLocalId('local-1')).toBe(true);
    expect(isGuestCharacterId('server-1')).toBe(false);
    expect(isGuestEncounterId(null)).toBe(false);
    expect(localUuid('nope')).toBeNull();
    expect(createGuestLocalId().startsWith('local-')).toBe(true);
  });
});
