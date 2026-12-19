/**
 * Guest local ids — SSR-safe prefix checks.
 * Imports nothing from window, localStorage, indexedDB, or portrait.ts.
 */

const GUEST_PREFIX = 'local-';

export function isGuestLocalId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(GUEST_PREFIX);
}

export function isGuestCharacterId(id: string | null | undefined): boolean {
  return isGuestLocalId(id);
}

export function isGuestEncounterId(id: string | null | undefined): boolean {
  return isGuestLocalId(id);
}

/** UUID embedded in `local-<uuid>`, or null when `id` is not a guest local id. */
export function localUuid(id: string): string | null {
  if (!isGuestLocalId(id)) return null;
  const raw = id.slice(GUEST_PREFIX.length);
  return raw.length > 0 ? raw : null;
}

export function createGuestLocalId(): string {
  return `${GUEST_PREFIX}${crypto.randomUUID()}`;
}
