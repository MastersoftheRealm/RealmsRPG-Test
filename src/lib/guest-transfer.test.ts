import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ABILITIES } from '@/types/abilities';
import { ApiError } from '@/lib/api-client';
import {
  installGuestLocalMemoryBackend,
  uninstallGuestLocalMemoryBackend,
} from '@/test-helpers/guest-local-memory';
import {
  createGuestCharacterRecord,
  createGuestEncounterRecord,
  guestLocalGet,
  guestLocalPut,
  listGuestCharacters,
  saveGuestLibraryDesign,
} from '@/lib/guest-local';
import { personalRollLogStorageKey } from '@/lib/rolls/personal-roll-log-storage';
import { ROLE_QUOTA_EXCEEDED_CODE } from '@/lib/role-quota-messages';
import type { Character } from '@/types';
import type { Encounter } from '@/types/encounter';

const createCharacter = vi.hoisted(() => vi.fn());
const saveCharacter = vi.hoisted(() => vi.fn());
const createEncounter = vi.hoisted(() => vi.fn());
const saveToLibrary = vi.hoisted(() => vi.fn());
const uploadCharacterPortraitFromDataUrl = vi.hoisted(() => vi.fn());

vi.mock('@/services/character-service', () => ({
  createCharacter: (...args: unknown[]) => createCharacter(...args),
  saveCharacter: (...args: unknown[]) => saveCharacter(...args),
}));

vi.mock('@/services/encounter-service', () => ({
  createEncounter: (...args: unknown[]) => createEncounter(...args),
}));

vi.mock('@/services/library-service', () => ({
  saveToLibrary: (...args: unknown[]) => saveToLibrary(...args),
}));

vi.mock('@/lib/portrait', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/portrait')>();
  return {
    ...actual,
    uploadCharacterPortraitFromDataUrl: (...args: unknown[]) =>
      uploadCharacterPortraitFromDataUrl(...args),
  };
});

import {
  characterUsesUntickedLocalDesigns,
  listGuestTransferItems,
  transferGuestItem,
  transferSelectedGuestItems,
} from './guest-transfer';
import { localUuid } from '@/lib/guest-local/ids';

const PORTRAIT =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('guest transfer engine (1dfe8wf68eq)', () => {
  beforeEach(() => {
    installGuestLocalMemoryBackend();
    createCharacter.mockReset();
    saveCharacter.mockReset();
    createEncounter.mockReset();
    saveToLibrary.mockReset();
    uploadCharacterPortraitFromDataUrl.mockReset();
    saveCharacter.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    uninstallGuestLocalMemoryBackend();
  });

  it('lists local characters, encounters, and designs without uploading', async () => {
    await createGuestCharacterRecord({ name: 'Aerin', level: 1, abilities: DEFAULT_ABILITIES });
    await createGuestEncounterRecord({
      name: 'Cave fight',
      type: 'combat',
      status: 'preparing',
      combatants: [],
      round: 0,
      currentTurnIndex: 0,
      isActive: false,
      applySurprise: false,
    } as Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>);
    await saveGuestLibraryDesign('powers', { name: 'Guest Bolt' });

    const items = await listGuestTransferItems();
    expect(items.map((item) => item.name).sort()).toEqual(['Aerin', 'Cave fight', 'Guest Bolt']);
    expect(createCharacter).not.toHaveBeenCalled();
    expect(createEncounter).not.toHaveBeenCalled();
    expect(saveToLibrary).not.toHaveBeenCalled();
  });

  it('keeps the local design when library create returns 403 quota', async () => {
    const id = await saveGuestLibraryDesign('powers', { name: 'Quota bolt' });
    saveToLibrary.mockRejectedValueOnce(
      new ApiError('quota', 403, {
        code: ROLE_QUOTA_EXCEEDED_CODE,
        role: 'new_player',
        resource: 'custom_powers',
        currentCount: 5,
        maxAllowed: 5,
      }),
    );

    const result = await transferGuestItem({ id, kind: 'powers', name: 'Quota bolt' });
    expect(result.ok).toBe(false);
    expect(result.quotaMessage).toContain('custom power');
    expect(await guestLocalGet('powers', id)).not.toBeNull();
  });

  it('keeps the local character when create returns 403 quota', async () => {
    const id = await createGuestCharacterRecord({
      name: 'Quota hero',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    createCharacter.mockRejectedValueOnce(
      new ApiError('quota', 403, {
        code: ROLE_QUOTA_EXCEEDED_CODE,
        role: 'new_player',
        resource: 'characters',
        currentCount: 3,
        maxAllowed: 3,
      }),
    );

    const result = await transferGuestItem({ id, kind: 'character', name: 'Quota hero' });
    expect(result.ok).toBe(false);
    expect(result.quotaMessage).toContain('New Player');
    expect(await guestLocalGet('character', id)).not.toBeNull();
    expect(await listGuestCharacters()).toHaveLength(1);
  });

  it('does not delete the local character until portrait upload returns a URL', async () => {
    const id = await createGuestCharacterRecord({
      name: 'Portrait hero',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      portrait: PORTRAIT,
    });
    const requestId = localUuid(id);
    createCharacter.mockResolvedValueOnce('server-portrait');
    uploadCharacterPortraitFromDataUrl.mockRejectedValueOnce(new Error('upload failed'));

    const failed = await transferGuestItem({ id, kind: 'character', name: 'Portrait hero' });
    expect(failed.ok).toBe(false);
    expect(await guestLocalGet('character', id)).not.toBeNull();

    createCharacter.mockResolvedValueOnce('server-portrait');
    uploadCharacterPortraitFromDataUrl.mockResolvedValueOnce({ url: 'https://cdn.example/p.png' });
    const retried = await transferGuestItem({ id, kind: 'character', name: 'Portrait hero' });
    expect(retried.ok).toBe(true);
    expect(createCharacter.mock.calls[1]?.[1]).toEqual({ clientRequestId: requestId });
    expect(await guestLocalGet('character', id)).toBeNull();
  });

  it('rewrites design refs to cloudId when the character transfers later', async () => {
    const powerId = await saveGuestLibraryDesign('powers', { name: 'Guest Bolt' });
    const characterId = await createGuestCharacterRecord({
      name: 'Caster',
      level: 1,
      abilities: DEFAULT_ABILITIES,
      powers: [{ id: powerId, name: 'Guest Bolt' }],
    });
    saveToLibrary.mockResolvedValueOnce('cloud-power');
    const designResult = await transferGuestItem({
      id: powerId,
      kind: 'powers',
      name: 'Guest Bolt',
    });
    expect(designResult.ok).toBe(true);
    const kept = await guestLocalGet<{ cloudId?: string }>('powers', powerId);
    expect(kept?.cloudId).toBe('cloud-power');

    createCharacter.mockImplementation(async (payload: Partial<Character>) => {
      expect(payload.powers).toEqual([{ id: 'cloud-power', name: 'Guest Bolt' }]);
      return 'server-caster';
    });
    const characterResult = await transferGuestItem({
      id: characterId,
      kind: 'character',
      name: 'Caster',
    });
    expect(characterResult.ok).toBe(true);
    expect(await guestLocalGet('powers', powerId)).toBeNull();
  });

  it('posts an encounter whose combatant sourceId is still local-', async () => {
    const characterId = await createGuestCharacterRecord({
      name: 'Local fighter',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    const encounterId = await createGuestEncounterRecord({
      name: 'Local source fight',
      type: 'combat',
      status: 'preparing',
      combatants: [
        {
          id: 'c1',
          name: 'Local fighter',
          sourceId: characterId,
          currentHealth: 8,
          maxHealth: 8,
        },
      ],
      round: 0,
      currentTurnIndex: 0,
      isActive: false,
      applySurprise: false,
    } as Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>);
    createEncounter.mockImplementation(
      async (payload: { combatants?: Array<{ sourceId?: string }> }) => {
        expect(payload.combatants?.[0]?.sourceId).toBe(characterId);
        return 'server-enc';
      },
    );

    const result = await transferGuestItem({
      id: encounterId,
      kind: 'encounter',
      name: 'Local source fight',
    });
    expect(result.ok).toBe(true);
    expect(saveCharacter).not.toHaveBeenCalled();
    expect(await guestLocalGet('encounter', encounterId)).toBeNull();
    expect(await guestLocalGet('character', characterId)).not.toBeNull();
  });

  it('renames the roll log only after the character row and portrait succeed', async () => {
    const id = await createGuestCharacterRecord({
      name: 'Roller',
      level: 1,
      abilities: DEFAULT_ABILITIES,
    });
    localStorage.setItem(
      personalRollLogStorageKey(id),
      JSON.stringify([
        {
          id: 'r1',
          timestamp: new Date().toISOString(),
          type: 'skill',
          title: 'Jump',
          dice: [],
          modifier: 0,
          total: 12,
        },
      ]),
    );
    createCharacter.mockResolvedValueOnce('server-roller');
    const result = await transferGuestItem({ id, kind: 'character', name: 'Roller' });
    expect(result.ok).toBe(true);
    expect(localStorage.getItem(personalRollLogStorageKey(id))).toBeNull();
    expect(localStorage.getItem(personalRollLogStorageKey('server-roller'))).toContain('Jump');
  });

  it('flags a ticked character that still references an unticked local design', async () => {
    const powerId = await saveGuestLibraryDesign('powers', { name: 'Guest Bolt' });
    const character = {
      powers: [{ id: powerId, name: 'Guest Bolt' }],
    };
    expect(
      characterUsesUntickedLocalDesigns(character, new Set(['local-char']), new Set([powerId])),
    ).toBe(true);
    await guestLocalPut('character', {
      id: 'local-char',
      name: 'Hint',
      powers: [{ id: powerId, name: 'Guest Bolt' }],
    });
    const results = await transferSelectedGuestItems(
      [{ id: 'local-char', kind: 'character', name: 'Hint' }],
      new Set(),
    );
    expect(results).toEqual([]);
    expect(createCharacter).not.toHaveBeenCalled();
  });
});
