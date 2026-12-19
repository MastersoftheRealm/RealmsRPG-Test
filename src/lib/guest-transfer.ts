/**
 * Selective guest-to-account transfer. Sign-in never uploads; the player opts in per row.
 */

import { isApiError } from '@/lib/api-client';
import { isClientRequestId } from '@/lib/character-save';
import { collectCharacterLibraryRefIds } from '@/lib/character-view-enrichment';
import { GUEST_TRANSFER_ITEM_FAILURE } from '@/lib/guest-local/copy';
import {
  getGuestCharacterPortraitDataUrl,
  guestLocal,
  guestLocalGet,
  guestLocalPut,
  guestLocalRemove,
} from '@/lib/guest-local';
import { isGuestLocalId, localUuid } from '@/lib/guest-local/ids';
import type { GuestRecord } from '@/lib/guest-local/backend';
import { uploadCharacterPortraitFromDataUrl } from '@/lib/portrait';
import { formatRoleQuotaExceededMessage } from '@/lib/role-quota-messages';
import {
  personalRollLogStorageKey,
  readPersonalRollLog,
  writePersonalRollLog,
} from '@/lib/rolls/personal-roll-log-storage';
import { createCharacter, saveCharacter } from '@/services/character-service';
import { createEncounter } from '@/services/encounter-service';
import { saveToLibrary } from '@/services/library-service';
import type { Character } from '@/types';
import type { Encounter } from '@/types/encounter';
import type { LibraryItemType } from '@/types/library';

const GUEST_TRANSFER_DESIGN_KINDS = [
  'powers',
  'techniques',
  'empowered-techniques',
  'items',
  'creatures',
  'species',
] as const satisfies readonly LibraryItemType[];

export type GuestTransferKind = 'character' | 'encounter' | LibraryItemType;

export interface GuestTransferItem {
  id: string;
  kind: GuestTransferKind;
  name: string;
}

export interface GuestTransferItemResult {
  id: string;
  ok: boolean;
  error?: string | undefined;
  quotaMessage?: string | undefined;
}

const DESIGN_KIND_SET = new Set<string>(GUEST_TRANSFER_DESIGN_KINDS);

function isDesignKind(kind: GuestTransferKind): kind is LibraryItemType {
  return DESIGN_KIND_SET.has(kind);
}

function clientRequestIdForGuest(localId: string): string | undefined {
  const raw = localUuid(localId);
  return raw && isClientRequestId(raw) ? raw : undefined;
}

function collectCharacterTransferRefIds(character: unknown): string[] {
  const library = collectCharacterLibraryRefIds(character);
  const data = (character ?? {}) as Record<string, unknown>;
  const ancestry = (data.ancestry ?? {}) as Record<string, unknown>;
  const species = new Set<string>();
  collectUnknownIds(ancestry.id, species);
  collectUnknownIds(ancestry.speciesIds, species);
  collectUnknownIds(ancestry.selectedFlawSpeciesId, species);
  const empowered = new Set<string>();
  collectUnknownIds(data.empoweredTechniques, empowered);
  return [
    ...library.powers,
    ...library.techniques,
    ...library.items,
    ...library.creatures,
    ...species,
    ...empowered,
  ];
}

function collectUnknownIds(value: unknown, into: Set<string>): void {
  if (value == null) return;
  if (Array.isArray(value)) {
    for (const entry of value) collectUnknownIds(entry, into);
    return;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const id = String(value).trim();
    if (id) into.add(id);
    return;
  }
  if (typeof value === 'object') {
    const ref = value as { id?: unknown; docId?: unknown; refId?: unknown };
    for (const candidate of [ref.id, ref.docId, ref.refId]) {
      if (typeof candidate === 'string' || typeof candidate === 'number') {
        const id = String(candidate).trim();
        if (id) into.add(id);
      }
    }
  }
}

export function characterUsesUntickedLocalDesigns(
  character: unknown,
  selectedIds: ReadonlySet<string>,
  localDesignIds: ReadonlySet<string>,
): boolean {
  return collectCharacterTransferRefIds(character).some(
    (id) => isGuestLocalId(id) && localDesignIds.has(id) && !selectedIds.has(id),
  );
}

function rewriteIds(value: unknown, cloudIds: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') return cloudIds.get(value) ?? value;
  if (Array.isArray(value)) return value.map((entry) => rewriteIds(entry, cloudIds));
  if (value && typeof value === 'object') {
    const next: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      next[key] = rewriteIds(entry, cloudIds);
    }
    return next;
  }
  return value;
}

export async function listGuestTransferItems(): Promise<GuestTransferItem[]> {
  const items: GuestTransferItem[] = [];
  const characters = await guestLocal.list('character');
  for (const row of characters) {
    items.push({
      id: row.id,
      kind: 'character',
      name: typeof row.name === 'string' && row.name ? row.name : row.id,
    });
  }
  const encounters = await guestLocal.list('encounter');
  for (const row of encounters) {
    items.push({
      id: row.id,
      kind: 'encounter',
      name: typeof row.name === 'string' && row.name ? row.name : row.id,
    });
  }
  for (const kind of GUEST_TRANSFER_DESIGN_KINDS) {
    const rows = await guestLocal.list(kind);
    for (const row of rows) {
      items.push({
        id: row.id,
        kind,
        name: typeof row.name === 'string' && row.name ? row.name : row.id,
      });
    }
  }
  return items;
}

function quotaMessageFromError(err: unknown): string | undefined {
  if (!isApiError(err) || err.status !== 403) return undefined;
  const body = err.body;
  if (!body || typeof body !== 'object') return undefined;
  const record = body as Record<string, unknown>;
  if (record.code !== 'ROLE_QUOTA_EXCEEDED') return undefined;
  if (
    typeof record.role === 'string' &&
    typeof record.resource === 'string' &&
    typeof record.currentCount === 'number' &&
    typeof record.maxAllowed === 'number'
  ) {
    return formatRoleQuotaExceededMessage({
      role: record.role,
      resource: record.resource as
        | 'characters'
        | 'campaigns'
        | 'custom_powers'
        | 'custom_techniques'
        | 'custom_armaments'
        | 'custom_creatures',
      currentCount: record.currentCount,
      maxAllowed: record.maxAllowed,
    });
  }
  return typeof record.error === 'string' ? record.error : undefined;
}

function failureResult(id: string, err: unknown): GuestTransferItemResult {
  const quotaMessage = quotaMessageFromError(err);
  return {
    id,
    ok: false,
    error: GUEST_TRANSFER_ITEM_FAILURE,
    ...(quotaMessage ? { quotaMessage } : {}),
  };
}

async function loadCloudIdMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const kind of GUEST_TRANSFER_DESIGN_KINDS) {
    const rows = await guestLocal.list(kind);
    for (const row of rows) {
      if (typeof row.cloudId === 'string' && row.cloudId) map.set(row.id, row.cloudId);
    }
  }
  return map;
}

function encounterReferencedLocalIds(encounter: Encounter): string[] {
  const ids: string[] = [];
  for (const combatant of encounter.combatants ?? []) {
    if (typeof combatant.sourceId === 'string' && isGuestLocalId(combatant.sourceId)) {
      ids.push(combatant.sourceId);
    }
  }
  const participants = encounter.skillEncounter?.participants ?? [];
  for (const participant of participants) {
    const sourceId = (participant as { sourceId?: unknown }).sourceId;
    if (typeof sourceId === 'string' && isGuestLocalId(sourceId)) ids.push(sourceId);
  }
  return ids;
}

async function localStillReferenced(localId: string): Promise<boolean> {
  const characters = await guestLocal.list('character');
  for (const row of characters) {
    if (collectCharacterTransferRefIds(row).includes(localId)) return true;
  }
  const encounters = await guestLocal.list('encounter');
  for (const row of encounters) {
    const encounter = row as unknown as Encounter;
    if (encounterReferencedLocalIds(encounter).includes(localId)) return true;
    if (collectCharacterTransferRefIds(row).includes(localId)) return true;
  }
  return false;
}

async function maybeRemoveTransferredDesign(kind: LibraryItemType, localId: string): Promise<void> {
  if (await localStillReferenced(localId)) return;
  await guestLocalRemove(kind, localId);
}

function renameRollLog(fromCharacterId: string, toCharacterId: string): void {
  if (typeof localStorage === 'undefined') return;
  const fromKey = personalRollLogStorageKey(fromCharacterId);
  const toKey = personalRollLogStorageKey(toCharacterId);
  const existing = readPersonalRollLog(fromKey);
  if (existing.length === 0 && !localStorage.getItem(fromKey)) return;
  const already = readPersonalRollLog(toKey);
  writePersonalRollLog(toKey, already.length > 0 ? already : existing);
  localStorage.removeItem(fromKey);
}

function guestCharacterToCreatePayload(guest: Character): Partial<Character> {
  const rest: Partial<Character> = { ...guest };
  delete rest.id;
  delete rest.createdAt;
  delete rest.updatedAt;
  delete rest.userId;
  delete rest.portrait;
  return rest;
}

async function transferCharacter(localId: string): Promise<GuestTransferItemResult> {
  const guest = await guestLocalGet<Character>('character', localId);
  if (!guest) return { id: localId, ok: true };
  try {
    const cloudIds = await loadCloudIdMap();
    const rewritten = rewriteIds(guest, cloudIds) as Character;
    const portraitDataUrl = await getGuestCharacterPortraitDataUrl(guest.id);
    const clientRequestId = clientRequestIdForGuest(guest.id);
    const payload = guestCharacterToCreatePayload(rewritten);
    const newId = await createCharacter(payload, clientRequestId ? { clientRequestId } : {});
    if (portraitDataUrl) {
      const { url } = await uploadCharacterPortraitFromDataUrl(newId, portraitDataUrl);
      if (!url) throw new Error('Portrait upload returned no URL');
      const saved = await saveCharacter(newId, { portrait: url });
      if (!saved.ok) throw new Error('Portrait save failed');
    }
    renameRollLog(guest.id, newId);
    await guestLocalRemove('character', localId);
    for (const kind of GUEST_TRANSFER_DESIGN_KINDS) {
      const rows = await guestLocal.list(kind);
      for (const row of rows) {
        if (typeof row.cloudId === 'string' && row.cloudId) {
          await maybeRemoveTransferredDesign(kind, row.id);
        }
      }
    }
    return { id: localId, ok: true };
  } catch (err) {
    return failureResult(localId, err);
  }
}

async function transferEncounter(localId: string): Promise<GuestTransferItemResult> {
  const guest = await guestLocalGet<Encounter>('encounter', localId);
  if (!guest) return { id: localId, ok: true };
  try {
    const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...payload } = guest;
    void _id;
    void _createdAt;
    void _updatedAt;
    const clientRequestId = clientRequestIdForGuest(guest.id);
    await createEncounter(payload, clientRequestId ? { clientRequestId } : {});
    await guestLocalRemove('encounter', localId);
    for (const kind of GUEST_TRANSFER_DESIGN_KINDS) {
      const rows = await guestLocal.list(kind);
      for (const row of rows) {
        if (typeof row.cloudId === 'string' && row.cloudId) {
          await maybeRemoveTransferredDesign(kind, row.id);
        }
      }
    }
    return { id: localId, ok: true };
  } catch (err) {
    return failureResult(localId, err);
  }
}

async function transferDesign(
  kind: LibraryItemType,
  localId: string,
): Promise<GuestTransferItemResult> {
  const guest = await guestLocalGet<GuestRecord>(kind, localId);
  if (!guest) return { id: localId, ok: true };
  try {
    const {
      id: _id,
      docId: _docId,
      cloudId: _cloudId,
      createdAt: _createdAt,
      updatedAt: _updatedAt,
      ...payload
    } = guest;
    void _id;
    void _docId;
    void _cloudId;
    void _createdAt;
    void _updatedAt;
    const clientRequestId = clientRequestIdForGuest(localId);
    const cloudId = await saveToLibrary(kind, payload, clientRequestId ? { clientRequestId } : {});
    await guestLocalPut(kind, { ...guest, cloudId });
    await maybeRemoveTransferredDesign(kind, localId);
    return { id: localId, ok: true };
  } catch (err) {
    return failureResult(localId, err);
  }
}

export async function transferGuestItem(item: GuestTransferItem): Promise<GuestTransferItemResult> {
  if (item.kind === 'character') return transferCharacter(item.id);
  if (item.kind === 'encounter') return transferEncounter(item.id);
  if (isDesignKind(item.kind)) return transferDesign(item.kind, item.id);
  return failureResult(item.id, new Error('Unknown guest item'));
}

export async function transferSelectedGuestItems(
  items: GuestTransferItem[],
  selectedIds: ReadonlySet<string>,
): Promise<GuestTransferItemResult[]> {
  const selected = items.filter((item) => selectedIds.has(item.id));
  const designs = selected.filter((item) => isDesignKind(item.kind));
  const characters = selected.filter((item) => item.kind === 'character');
  const encounters = selected.filter((item) => item.kind === 'encounter');
  const results: GuestTransferItemResult[] = [];
  for (const item of [...designs, ...characters, ...encounters]) {
    results.push(await transferGuestItem(item));
  }
  return results;
}
