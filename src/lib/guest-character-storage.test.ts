import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ABILITIES } from '@/types/abilities';
import {
  createGuestCharacter,
  deleteGuestCharacter,
  duplicateGuestCharacter,
  getGuestCharacter,
  getGuestCharactersList,
  isGuestCharacterId,
  saveGuestCharacter,
} from './guest-character-storage';

const GUEST_LIST_KEY = 'realms_guest_characters';

function installMemoryStorage() {
  const store = new Map<string, string>();
  const memory: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => (store.has(key) ? store.get(key)! : null),
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: memory,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: globalThis,
    configurable: true,
    writable: true,
  });
}

function guestCharacterStorageKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith('realms_character_local-')) {
      keys.push(key);
    }
  }
  return keys;
}

describe('guest-character-storage', () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('tags ids with local- prefix', () => {
    const id = createGuestCharacter({
      name: 'Aerin',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    expect(isGuestCharacterId(id)).toBe(true);
    expect(isGuestCharacterId('not-local')).toBe(false);
  });

  it('round-trips a finished character and list summary', () => {
    const id = createGuestCharacter({
      name: 'Aerin',
      level: 2,
      abilities: DEFAULT_ABILITIES,
      archetype: { name: 'Berserker' } as never,
      ancestry: { name: 'Human' } as never,
    });
    const stored = getGuestCharacter(id);
    expect(stored?.name).toBe('Aerin');
    expect(stored?.visibility).toBe('private');
    expect(stored?.userId).toBeUndefined();
    const list = getGuestCharactersList();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id,
      name: 'Aerin',
      level: 2,
      archetypeName: 'Berserker',
      ancestryName: 'Human',
    });
  });

  it('updates dirty fields without dropping identity', () => {
    const id = createGuestCharacter({
      name: 'Aerin',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      currentHealth: 10,
    });
    saveGuestCharacter(id, { currentHealth: 7 });
    expect(getGuestCharacter(id)?.currentHealth).toBe(7);
    expect(getGuestCharacter(id)?.name).toBe('Aerin');
  });

  it('drops a cleared temp modifier instead of keeping the stored one (86e3juw04)', () => {
    const id = createGuestCharacter({
      name: 'Aerin',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      tempModifiers: { abilities: { strength: 1 } },
    });
    saveGuestCharacter(id, {
      tempModifiers: null,
    } as unknown as Parameters<typeof saveGuestCharacter>[1]);
    const stored = getGuestCharacter(id);
    expect(stored).not.toHaveProperty('tempModifiers');
    expect(stored?.name).toBe('Aerin');
  });

  it('allows more than the former cap of 3 guest characters', () => {
    for (let i = 0; i < 3; i += 1) {
      createGuestCharacter({ name: `Hero ${i}`, level: 1, abilities: DEFAULT_ABILITIES });
    }
    const fourthId = createGuestCharacter({
      name: 'Hero 3',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    expect(getGuestCharacter(fourthId)?.name).toBe('Hero 3');
    expect(getGuestCharactersList()).toHaveLength(4);

    for (let i = 4; i < 10; i += 1) {
      createGuestCharacter({ name: `Hero ${i}`, level: 1, abilities: DEFAULT_ABILITIES });
    }
    expect(getGuestCharactersList()).toHaveLength(10);
  });

  it('rolls back the character key when the list write hits storage quota', () => {
    const seededIds = [
      createGuestCharacter({ name: 'Seeded 0', level: 1, abilities: DEFAULT_ABILITIES }),
      createGuestCharacter({ name: 'Seeded 1', level: 1, abilities: DEFAULT_ABILITIES }),
    ];
    const listBefore = localStorage.getItem(GUEST_LIST_KEY);
    expect(listBefore).not.toBeNull();
    const keysBefore = new Set(guestCharacterStorageKeys());

    const quotaError = new DOMException('Quota exceeded', 'QuotaExceededError');
    const setItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === GUEST_LIST_KEY) {
        throw quotaError;
      }
      setItem(key, value);
    });

    expect(() =>
      createGuestCharacter({ name: 'New', level: 1, abilities: DEFAULT_ABILITIES }),
    ).toThrow(quotaError);

    expect(guestCharacterStorageKeys().sort()).toEqual([...keysBefore].sort());
    expect(localStorage.getItem(GUEST_LIST_KEY)).toBe(listBefore);
    for (const id of seededIds) {
      expect(getGuestCharacter(id)?.name).toMatch(/^Seeded /);
    }
  });

  it('duplicates until the cap, then deletes', () => {
    const id = createGuestCharacter({
      name: 'Aerin',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    const copyId = duplicateGuestCharacter(id);
    expect(copyId).not.toBe(id);
    expect(getGuestCharacter(copyId)?.name).toBe('Aerin (Copy)');
    deleteGuestCharacter(id);
    expect(getGuestCharacter(id)).toBeNull();
    expect(getGuestCharactersList()).toHaveLength(1);
  });

  it('omits oversized data-URL portraits', () => {
    const huge = `data:image/jpeg;base64,${'A'.repeat(800 * 1024)}`;
    const id = createGuestCharacter({
      name: 'Aerin',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      portrait: huge,
    });
    expect(getGuestCharacter(id)?.portrait).toBeUndefined();
  });
});
