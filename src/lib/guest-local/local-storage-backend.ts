/**
 * localStorage fallback when IndexedDB is unavailable.
 * Portraits are stored as data URLs because localStorage cannot hold Blobs.
 */

import { cloneRecord, type GuestKind, type GuestLocalBackend, type GuestRecord } from './backend';

const RECORD_PREFIX = 'realms_guest_idb_fallback:record:';
const PORTRAIT_PREFIX = 'realms_guest_idb_fallback:portrait:';
const META_PREFIX = 'realms_guest_idb_fallback:meta:';

function storage(): Storage {
  if (typeof localStorage === 'undefined') {
    throw new Error('localStorage is not available');
  }
  return localStorage;
}

function blobFromDataUrl(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  if (comma === -1 || !dataUrl.startsWith('data:')) {
    throw new Error('Invalid data URL');
  }
  const header = dataUrl.slice(0, comma);
  const base64 = dataUrl.slice(comma + 1);
  const mimeMatch = /^data:([^;,]+)/.exec(header);
  const mime = mimeMatch?.[1]?.trim() || 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read portrait blob'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read portrait blob'));
    reader.readAsDataURL(blob);
  });
}

export class LocalStorageBackend implements GuestLocalBackend {
  async list(kind: GuestKind): Promise<GuestRecord[]> {
    const store = storage();
    const rows: GuestRecord[] = [];
    const prefix = `${RECORD_PREFIX}${kind}:`;
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (!key?.startsWith(prefix)) continue;
      const raw = store.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as GuestRecord;
        if (parsed && typeof parsed.id === 'string') rows.push(parsed);
      } catch {
        // skip corrupt rows
      }
    }
    return rows;
  }

  async get(kind: GuestKind, id: string): Promise<GuestRecord | null> {
    const raw = storage().getItem(`${RECORD_PREFIX}${kind}:${id}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as GuestRecord;
      return parsed && typeof parsed.id === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }

  async put(kind: GuestKind, record: GuestRecord): Promise<void> {
    if (typeof record.id !== 'string' || !record.id) {
      throw new Error('Guest record is missing id');
    }
    storage().setItem(`${RECORD_PREFIX}${kind}:${record.id}`, JSON.stringify(cloneRecord(record)));
  }

  async remove(kind: GuestKind, id: string): Promise<void> {
    const store = storage();
    store.removeItem(`${RECORD_PREFIX}${kind}:${id}`);
    if (kind === 'character') store.removeItem(`${PORTRAIT_PREFIX}${id}`);
  }

  async getPortrait(characterId: string): Promise<Blob | null> {
    const raw = storage().getItem(`${PORTRAIT_PREFIX}${characterId}`);
    if (!raw) return null;
    try {
      return blobFromDataUrl(raw);
    } catch {
      return null;
    }
  }

  async putPortrait(characterId: string, blob: Blob): Promise<void> {
    const dataUrl = await blobToDataUrl(blob);
    storage().setItem(`${PORTRAIT_PREFIX}${characterId}`, dataUrl);
  }

  async removePortrait(characterId: string): Promise<void> {
    storage().removeItem(`${PORTRAIT_PREFIX}${characterId}`);
  }

  async getMeta(key: string): Promise<unknown> {
    const raw = storage().getItem(`${META_PREFIX}${key}`);
    if (raw == null) return undefined;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return raw;
    }
  }

  async putMeta(key: string, value: unknown): Promise<void> {
    storage().setItem(`${META_PREFIX}${key}`, JSON.stringify(value));
  }
}

export function probeLocalStorageWritable(): void {
  const store = storage();
  const probeKey = 'realms_guest_idb_fallback:probe';
  store.setItem(probeKey, '1');
  store.removeItem(probeKey);
}
