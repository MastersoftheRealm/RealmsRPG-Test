/**
 * Async guest-local backend contract. No sync list/get/put/remove.
 */

export type GuestKind =
  | 'character'
  | 'encounter'
  | 'powers'
  | 'techniques'
  | 'empowered-techniques'
  | 'items'
  | 'creatures'
  | 'species';

export interface GuestRecord {
  id: string;
  updatedAt?: string | Date | undefined;
  [key: string]: unknown;
}

export interface GuestLocalBackend {
  list(kind: GuestKind): Promise<GuestRecord[]>;
  get(kind: GuestKind, id: string): Promise<GuestRecord | null>;
  put(kind: GuestKind, record: GuestRecord): Promise<void>;
  remove(kind: GuestKind, id: string): Promise<void>;
  getPortrait(characterId: string): Promise<Blob | null>;
  putPortrait(characterId: string, blob: Blob): Promise<void>;
  removePortrait(characterId: string): Promise<void>;
  getMeta(key: string): Promise<unknown>;
  putMeta(key: string, value: unknown): Promise<void>;
}

export const GUEST_STORAGE_BLOCKED_MESSAGE =
  'This browser is blocking saved data. Work in this tab will be lost when you close it.';

export const GUEST_TAB_BLOCKED_MESSAGE =
  'Another tab is updating on-device saves. Retry in a moment.';

export const GUEST_FLUSH_PREFIX = 'realms_guest_flush:';

export const IMPORT_COMPLETE_META_KEY = 'importComplete';

export const BACKEND_WARNING_META_KEY = 'backendWarning';

export function readUpdatedAtMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

export function cloneRecord(record: GuestRecord): GuestRecord {
  return JSON.parse(JSON.stringify(record)) as GuestRecord;
}
