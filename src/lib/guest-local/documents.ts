/**
 * Character / encounter document helpers for the guest-local store.
 */

import { DEFAULT_ABILITIES } from '@/types/abilities';
import type { Character, CharacterSummary } from '@/types';
import type { Encounter, EncounterSummary } from '@/types/encounter';
import { resolveCharacterSaveName } from '@/lib/character/character-name-limit';
import { assertNoDuplicateCampaignCharacters } from '@/lib/encounter/unique-campaign-characters';
import type { GuestRecord } from './backend';
import { createGuestLocalId } from './ids';

export function characterSummaryFromRecord(
  character: Character,
  portraitUrl?: string,
): CharacterSummary {
  return {
    id: character.id,
    name: character.name,
    level: character.level,
    ...(portraitUrl ? { portrait: portraitUrl } : {}),
    ...(character.archetype?.name ? { archetypeName: character.archetype.name } : {}),
    ...(character.ancestry?.name ? { ancestryName: character.ancestry.name } : {}),
    status: character.status ?? 'complete',
    visibility: 'private',
    ...(character.updatedAt ? { updatedAt: character.updatedAt } : {}),
  };
}

export function encounterSummaryFromRecord(encounter: Encounter): EncounterSummary {
  return {
    id: encounter.id,
    name: encounter.name,
    description: encounter.description,
    type: encounter.type,
    status: encounter.status,
    combatantCount: encounter.combatants?.length ?? 0,
    participantCount: encounter.skillEncounter?.participants?.length ?? 0,
    round: encounter.round ?? 0,
    updatedAt: encounter.updatedAt,
    createdAt: encounter.createdAt,
  };
}

export function buildNewGuestCharacter(data: Partial<Character>): Character {
  const id = createGuestLocalId();
  const now = new Date().toISOString();
  const character: Character = {
    ...data,
    id,
    name: resolveCharacterSaveName(data.name),
    level: data.level || 1,
    abilities: data.abilities ?? DEFAULT_ABILITIES,
    visibility: 'private',
    createdAt: now,
    updatedAt: now,
  };
  delete character.userId;
  return character;
}

export function mergeGuestCharacterSave(
  existing: Character,
  data: Partial<Omit<Character, 'id' | 'createdAt'>>,
): Character {
  const updated: Character = {
    ...existing,
    ...data,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
    visibility: 'private',
  };
  delete updated.userId;
  const record = updated as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(data)) {
    if (
      value === null &&
      key !== 'portrait' &&
      key !== 'id' &&
      key !== 'createdAt' &&
      key !== 'updatedAt' &&
      key !== 'visibility' &&
      key !== 'userId'
    ) {
      delete record[key];
    }
  }
  return updated;
}

export function buildNewGuestEncounter(
  data: Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>,
): Encounter {
  const now = new Date().toISOString();
  const encounter: Encounter = {
    ...data,
    id: createGuestLocalId(),
    createdAt: now,
    updatedAt: now,
  };
  assertNoDuplicateCampaignCharacters(encounter);
  return encounter;
}

export function mergeGuestEncounterSave(
  existing: Encounter,
  data: Partial<Omit<Encounter, 'id' | 'createdAt'>>,
): Encounter {
  const updated: Encounter = {
    ...existing,
    ...data,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  };
  assertNoDuplicateCampaignCharacters(updated);
  return updated;
}

export function asCharacter(record: GuestRecord | null): Character | null {
  if (!record || typeof record.id !== 'string') return null;
  return record as unknown as Character;
}

export function asEncounter(record: GuestRecord | null): Encounter | null {
  if (!record || typeof record.id !== 'string') return null;
  return record as unknown as Encounter;
}
