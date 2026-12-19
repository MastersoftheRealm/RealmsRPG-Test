/**
 * pagehide / hidden-tab journal for local- documents.
 * Synchronous localStorage write is the reload guarantee; IndexedDB put starts immediately.
 */

import { GUEST_FLUSH_PREFIX, readUpdatedAtMs, type GuestKind, type GuestRecord } from './backend';
import { isGuestLocalId } from './ids';

export interface GuestFlushJournal {
  kind: GuestKind;
  document: GuestRecord;
}

function guestFlushKey(id: string): string {
  return `${GUEST_FLUSH_PREFIX}${id}`;
}

export function writeGuestFlushJournal(kind: GuestKind, document: GuestRecord): void {
  if (typeof localStorage === 'undefined') return;
  if (!isGuestLocalId(document.id)) return;
  const payload: GuestFlushJournal = { kind, document };
  try {
    localStorage.setItem(guestFlushKey(document.id), JSON.stringify(payload));
  } catch {
    // A full localStorage must not throw during pagehide.
  }
}

export function readGuestFlushJournal(id: string): GuestFlushJournal | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(guestFlushKey(id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestFlushJournal | GuestRecord;
    if (parsed && typeof parsed === 'object' && 'document' in parsed && 'kind' in parsed) {
      const journal = parsed as GuestFlushJournal;
      if (journal.document && typeof journal.document.id === 'string') return journal;
    }
    if (parsed && typeof parsed === 'object' && typeof (parsed as GuestRecord).id === 'string') {
      const document = parsed as GuestRecord;
      const kind: GuestKind =
        Array.isArray(document.combatants) || document.type ? 'encounter' : 'character';
      return { kind, document };
    }
    return null;
  } catch {
    return null;
  }
}

export function deleteGuestFlushJournal(id: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(guestFlushKey(id));
  } catch {
    // ignore
  }
}

export function journalIsNewer(journal: GuestRecord, stored: GuestRecord | null): boolean {
  if (!stored) return true;
  return readUpdatedAtMs(journal.updatedAt) > readUpdatedAtMs(stored.updatedAt);
}
