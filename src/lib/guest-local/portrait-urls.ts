/**
 * Character portrait Blob cache. UI still receives a string URL.
 * Saved JSON never contains blob: URLs.
 */

import { MAX_PORTRAIT_DATA_URL_LENGTH, PORTRAIT_DRAFT_TOO_LARGE } from '@/lib/portrait';

const urlCache = new Map<string, string>();

const MAX_PORTRAIT_BLOB_BYTES = 700 * 1024;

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

export function isBlobPortraitUrl(value: string | undefined): boolean {
  return typeof value === 'string' && value.startsWith('blob:');
}

function assertPortraitBlobSize(blob: Blob): void {
  if (blob.size > MAX_PORTRAIT_BLOB_BYTES) {
    throw new Error(PORTRAIT_DRAFT_TOO_LARGE);
  }
}

export function portraitBlobFromUnknown(portrait: unknown): Blob | null {
  if (typeof portrait !== 'string' || !portrait) return null;
  if (portrait.startsWith('blob:')) return null;
  if (portrait.startsWith('data:')) {
    if (portrait.length > MAX_PORTRAIT_DATA_URL_LENGTH) {
      throw new Error(PORTRAIT_DRAFT_TOO_LARGE);
    }
    const blob = blobFromDataUrl(portrait);
    assertPortraitBlobSize(blob);
    return blob;
  }
  return null;
}

export function rememberPortraitUrl(characterId: string, blob: Blob): string {
  const existing = urlCache.get(characterId);
  if (existing) return existing;
  const url = URL.createObjectURL(blob);
  urlCache.set(characterId, url);
  return url;
}

export function replacePortraitUrl(characterId: string, blob: Blob): string {
  revokePortraitUrl(characterId);
  const url = URL.createObjectURL(blob);
  urlCache.set(characterId, url);
  return url;
}

export function revokePortraitUrl(characterId: string): void {
  const existing = urlCache.get(characterId);
  if (!existing) return;
  URL.revokeObjectURL(existing);
  urlCache.delete(characterId);
}

export function revokeAllPortraitUrls(): void {
  for (const url of urlCache.values()) {
    URL.revokeObjectURL(url);
  }
  urlCache.clear();
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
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
  const buffer = Buffer.from(await blob.arrayBuffer());
  const mime = blob.type || 'image/jpeg';
  return `data:${mime};base64,${buffer.toString('base64')}`;
}
