import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  installGuestLocalMemoryBackend,
  uninstallGuestLocalMemoryBackend,
} from '@/test-helpers/guest-local-memory';
import { createGuestEncounterRecord, guestLocalGet } from '@/lib/guest-local';
import { deleteEncounter, getEncounter, persistEncounterSave } from './encounter-service';
import type { Encounter } from '@/types/encounter';

const apiGet = vi.hoisted(() => vi.fn());
const apiSave = vi.hoisted(() => vi.fn());
const apiRemove = vi.hoisted(() => vi.fn());

vi.mock('./resource-client', () => ({
  createResourceClient: () => ({
    list: vi.fn(),
    get: (...args: unknown[]) => apiGet(...args),
    create: vi.fn(),
    save: (...args: unknown[]) => apiSave(...args),
    remove: (...args: unknown[]) => apiRemove(...args),
  }),
}));

const leftoverEncounter = {
  name: 'Camp leftover',
  type: 'combat',
  status: 'preparing',
  combatants: [],
  round: 0,
  currentTurnIndex: 0,
  isActive: false,
  applySurprise: false,
} as Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>;

describe('signed-in leftover local- encounters', () => {
  beforeEach(() => {
    installGuestLocalMemoryBackend();
    apiGet.mockReset();
    apiSave.mockReset();
    apiRemove.mockReset();
  });

  afterEach(() => {
    uninstallGuestLocalMemoryBackend();
  });

  it('gets, saves, and deletes a local- encounter on device even when the caller is signed in', async () => {
    const id = await createGuestEncounterRecord(leftoverEncounter);

    expect((await getEncounter(id))?.name).toBe('Camp leftover');
    expect(apiGet).not.toHaveBeenCalled();

    await persistEncounterSave(id, { name: 'Still local' }, { signedIn: true });
    expect(apiSave).not.toHaveBeenCalled();
    expect((await guestLocalGet<Encounter>('encounter', id))?.name).toBe('Still local');

    await deleteEncounter(id);
    expect(apiRemove).not.toHaveBeenCalled();
    expect(await guestLocalGet('encounter', id)).toBeNull();
  });
});
