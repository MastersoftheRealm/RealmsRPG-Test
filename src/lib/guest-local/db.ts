/**
 * IndexedDB backend for `realms-guest` v1.
 * Touches indexedDB only inside functions after typeof indexedDB !== 'undefined'.
 */

import {
  GUEST_TAB_BLOCKED_MESSAGE,
  type GuestKind,
  type GuestLocalBackend,
  type GuestRecord,
} from './backend';

const DB_NAME = 'realms-guest';
const DB_VERSION = 1;
const RECORDS = 'records';
const PORTRAITS = 'portraits';
const META = 'meta';

let cachedDb: IDBDatabase | null = null;
let opening: Promise<IDBDatabase> | null = null;

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function dropCachedDb(): void {
  cachedDb = null;
  opening = null;
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

export async function openGuestIndexedDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    throw new DOMException('IndexedDB is not available', 'UnknownError');
  }
  if (cachedDb) return cachedDb;
  if (opening) return opening;

  opening = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      opening = null;
      reject(err);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RECORDS)) db.createObjectStore(RECORDS);
      if (!db.objectStoreNames.contains(PORTRAITS)) db.createObjectStore(PORTRAITS);
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    request.onblocked = () => {
      opening = null;
      reject(new Error(GUEST_TAB_BLOCKED_MESSAGE));
    };
    request.onerror = () => {
      opening = null;
      reject(request.error ?? new DOMException('IndexedDB open failed', 'UnknownError'));
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        dropCachedDb();
      };
      cachedDb = db;
      opening = null;
      resolve(db);
    };
  });

  return opening;
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => Promise<T> | T,
): Promise<T> {
  const db = await openGuestIndexedDb();
  const tx = db.transaction(storeName, mode);
  const store = tx.objectStore(storeName);
  const result = await run(store);
  await transactionDone(tx);
  return result;
}

export class IndexedDbBackend implements GuestLocalBackend {
  async list(kind: GuestKind): Promise<GuestRecord[]> {
    return withStore(RECORDS, 'readonly', async (store) => {
      const rows: GuestRecord[] = [];
      const request = store.openCursor();
      await new Promise<void>((resolve, reject) => {
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) {
            resolve();
            return;
          }
          const key = String(cursor.key);
          if (key.startsWith(`${kind}:`)) {
            const value = cursor.value as GuestRecord;
            if (value && typeof value.id === 'string') rows.push(value);
          }
          cursor.continue();
        };
        request.onerror = () => reject(request.error ?? new Error('IndexedDB list failed'));
      });
      return rows;
    });
  }

  async get(kind: GuestKind, id: string): Promise<GuestRecord | null> {
    return withStore(RECORDS, 'readonly', async (store) => {
      const value = await requestToPromise(store.get(`${kind}:${id}`));
      if (!value || typeof value !== 'object') return null;
      const record = value as GuestRecord;
      return typeof record.id === 'string' ? record : null;
    });
  }

  async put(kind: GuestKind, record: GuestRecord): Promise<void> {
    if (typeof record.id !== 'string' || !record.id) {
      throw new Error('Guest record is missing id');
    }
    await withStore(RECORDS, 'readwrite', (store) => {
      store.put(record, `${kind}:${record.id}`);
    });
  }

  async remove(kind: GuestKind, id: string): Promise<void> {
    const db = await openGuestIndexedDb();
    const stores = kind === 'character' ? [RECORDS, PORTRAITS] : [RECORDS];
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore(RECORDS).delete(`${kind}:${id}`);
    if (kind === 'character') tx.objectStore(PORTRAITS).delete(id);
    await transactionDone(tx);
  }

  async getPortrait(characterId: string): Promise<Blob | null> {
    return withStore(PORTRAITS, 'readonly', async (store) => {
      const value = await requestToPromise(store.get(characterId));
      return value instanceof Blob ? value : null;
    });
  }

  async putPortrait(characterId: string, blob: Blob): Promise<void> {
    await withStore(PORTRAITS, 'readwrite', (store) => {
      store.put(blob, characterId);
    });
  }

  async removePortrait(characterId: string): Promise<void> {
    await withStore(PORTRAITS, 'readwrite', (store) => {
      store.delete(characterId);
    });
  }

  async getMeta(key: string): Promise<unknown> {
    return withStore(META, 'readonly', async (store) => requestToPromise(store.get(key)));
  }

  async putMeta(key: string, value: unknown): Promise<void> {
    await withStore(META, 'readwrite', (store) => {
      store.put(value, key);
    });
  }
}

export async function runGuestImportTransaction(
  write: (stores: {
    records: IDBObjectStore;
    portraits: IDBObjectStore;
    meta: IDBObjectStore;
  }) => void,
): Promise<void> {
  const db = await openGuestIndexedDb();
  const tx = db.transaction([RECORDS, PORTRAITS, META], 'readwrite');
  write({
    records: tx.objectStore(RECORDS),
    portraits: tx.objectStore(PORTRAITS),
    meta: tx.objectStore(META),
  });
  await transactionDone(tx);
}
