/**
 * In-memory guest-local backend for tests and for tabs where storage is blocked.
 */

import { cloneRecord, type GuestKind, type GuestLocalBackend, type GuestRecord } from './backend';

export class MemoryBackend implements GuestLocalBackend {
  private readonly records = new Map<string, GuestRecord>();
  private readonly portraits = new Map<string, Blob>();
  private readonly meta = new Map<string, unknown>();
  failNextWrite: Error | null = null;

  private key(kind: GuestKind, id: string): string {
    return `${kind}:${id}`;
  }

  private throwIfWriteFails(): void {
    if (!this.failNextWrite) return;
    const err = this.failNextWrite;
    this.failNextWrite = null;
    throw err;
  }

  async list(kind: GuestKind): Promise<GuestRecord[]> {
    const rows: GuestRecord[] = [];
    for (const [key, record] of this.records) {
      if (key.startsWith(`${kind}:`)) rows.push(cloneRecord(record));
    }
    return rows;
  }

  async get(kind: GuestKind, id: string): Promise<GuestRecord | null> {
    const record = this.records.get(this.key(kind, id));
    return record ? cloneRecord(record) : null;
  }

  async put(kind: GuestKind, record: GuestRecord): Promise<void> {
    this.throwIfWriteFails();
    if (typeof record.id !== 'string' || !record.id) {
      throw new Error('Guest record is missing id');
    }
    this.records.set(this.key(kind, record.id), cloneRecord(record));
  }

  async remove(kind: GuestKind, id: string): Promise<void> {
    this.throwIfWriteFails();
    this.records.delete(this.key(kind, id));
    if (kind === 'character') this.portraits.delete(id);
  }

  async getPortrait(characterId: string): Promise<Blob | null> {
    return this.portraits.get(characterId) ?? null;
  }

  async putPortrait(characterId: string, blob: Blob): Promise<void> {
    this.throwIfWriteFails();
    this.portraits.set(characterId, blob);
  }

  async removePortrait(characterId: string): Promise<void> {
    this.portraits.delete(characterId);
  }

  async getMeta(key: string): Promise<unknown> {
    return this.meta.has(key) ? this.meta.get(key) : undefined;
  }

  async putMeta(key: string, value: unknown): Promise<void> {
    this.throwIfWriteFails();
    this.meta.set(key, value);
  }
}
