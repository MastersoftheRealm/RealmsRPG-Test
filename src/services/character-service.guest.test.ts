import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ABILITIES } from '@/types/abilities';
import { isGuestCharacterId } from '@/lib/guest-local/ids';
import { createGuestCharacterRecord } from '@/lib/guest-local';
import {
  installGuestLocalMemoryBackend,
  uninstallGuestLocalMemoryBackend,
} from '@/test-helpers/guest-local-memory';
import {
  deleteCharacter,
  duplicateCharacter,
  getCharacter,
  saveCharacter,
  saveCharacterWithConflictRetry,
} from './character-service';

const apiFetch = vi.hoisted(() => vi.fn());
const apiFetchOrNull = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api-client', () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
  apiFetchOrNull: (...args: unknown[]) => apiFetchOrNull(...args),
  isConflictError: () => false,
}));

describe('character-service guest local- ids', () => {
  beforeEach(() => {
    installGuestLocalMemoryBackend();
    apiFetch.mockReset();
    apiFetchOrNull.mockReset();
  });

  afterEach(() => {
    uninstallGuestLocalMemoryBackend();
  });

  it('loads, patches, and duplicates without hitting the characters API', async () => {
    const id = await createGuestCharacterRecord({
      name: 'Aerin',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      currentHealth: 8,
    });
    expect(isGuestCharacterId(id)).toBe(true);

    const loaded = await getCharacter(id);
    expect(loaded.character?.name).toBe('Aerin');
    expect(apiFetchOrNull).not.toHaveBeenCalled();

    await saveCharacter(id, { currentHealth: 3 });
    expect(apiFetch).not.toHaveBeenCalled();
    expect((await getCharacter(id)).character?.currentHealth).toBe(3);

    const missing = await saveCharacter('local-missing-character', { currentHealth: 1 });
    expect(missing).toEqual({ ok: false });

    const retry = await saveCharacterWithConflictRetry(
      id,
      { notes: 'local' },
      { mergeOnConflict: () => ({ dirty: {} }) },
    );
    expect(retry.ok).toBe(true);
    if (retry.ok) expect(retry.applied).toEqual({ notes: 'local' });
    expect(apiFetch).not.toHaveBeenCalled();

    const missingRetry = await saveCharacterWithConflictRetry(
      'local-missing-character',
      { notes: 'gone' },
      { mergeOnConflict: () => ({ dirty: {} }) },
    );
    expect(missingRetry).toEqual({ ok: false });

    const copyId = await duplicateCharacter(id);
    expect(isGuestCharacterId(copyId)).toBe(true);
    expect(apiFetch).not.toHaveBeenCalled();

    await deleteCharacter(copyId);
    expect(apiFetch).not.toHaveBeenCalled();
    expect((await getCharacter(copyId)).character).toBeNull();
  });
});
