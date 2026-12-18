/**
 * Character save helpers: POST/PATCH body normalize (TASK-359) and persist floor
 * `clampSavedCurrency` (TASK-739 / TASK-749).
 */

import { leanCharacterArrayFieldsForRelationalSave } from '@/lib/character/relational-lean-save';
import { normalizeTempModifiers } from '@/lib/character/temp-modifiers';
import { normalizeCharacterForSave } from '@/lib/character/schema-normalize';
import { getErrorMessage, isApiError } from '@/lib/api-client';
import { stripClientRulesVersion } from '@/rules/rules-version';
import { removeUndefined } from '@/lib/utils/object';
import type { Character, CharacterTempModifiers } from '@/types';

/** Top-level keys rejected by `assert_character_document_mapped` — not sent to relational RPCs. */
const DEPRECATED_RELATIONAL_SAVE_KEYS = [
  'ancestryTraits',
  'flawTrait',
  'characteristicTrait',
] as const;

function readAncestryRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return Object.keys(record).length > 0 ? { ...record } : null;
}

export function migrateDeprecatedAncestryTraitFields(
  cleaned: Record<string, unknown>,
  storedDocument?: Record<string, unknown> | null,
): void {
  const ancestryTraits = cleaned.ancestryTraits;
  const flawTrait = cleaned.flawTrait;
  const characteristicTrait = cleaned.characteristicTrait;

  const hasLegacy =
    (Array.isArray(ancestryTraits) && ancestryTraits.length > 0) ||
    (flawTrait !== undefined && flawTrait !== null && String(flawTrait).length > 0) ||
    (characteristicTrait !== undefined &&
      characteristicTrait !== null &&
      String(characteristicTrait).length > 0);

  if (!hasLegacy) return;

  const hasAncestryKey = Object.prototype.hasOwnProperty.call(cleaned, 'ancestry');
  const ancestry =
    (hasAncestryKey ? readAncestryRecord(cleaned.ancestry) : null) ??
    readAncestryRecord(storedDocument?.ancestry);

  if (!ancestry) {
    const promoted: Record<string, unknown> = {};
    if (Array.isArray(ancestryTraits) && ancestryTraits.length > 0) {
      promoted.selectedTraits = ancestryTraits;
    }
    if (flawTrait !== undefined && flawTrait !== null && String(flawTrait).length > 0) {
      promoted.selectedFlaw = flawTrait;
    }
    if (
      characteristicTrait !== undefined &&
      characteristicTrait !== null &&
      String(characteristicTrait).length > 0
    ) {
      promoted.selectedCharacteristic = characteristicTrait;
    }
    if (Object.keys(promoted).length > 0) {
      cleaned.ancestry = promoted;
    }
    return;
  }

  if (Array.isArray(ancestryTraits) && ancestryTraits.length > 0) {
    const current = ancestry.selectedTraits;
    if (!Array.isArray(current) || current.length === 0) {
      ancestry.selectedTraits = ancestryTraits;
    }
  }
  if (flawTrait !== undefined && flawTrait !== null && String(flawTrait).length > 0) {
    if (
      ancestry.selectedFlaw === undefined ||
      ancestry.selectedFlaw === null ||
      String(ancestry.selectedFlaw).length === 0
    ) {
      ancestry.selectedFlaw = flawTrait;
    }
  }
  if (
    characteristicTrait !== undefined &&
    characteristicTrait !== null &&
    String(characteristicTrait).length > 0
  ) {
    if (
      ancestry.selectedCharacteristic === undefined ||
      ancestry.selectedCharacteristic === null ||
      String(ancestry.selectedCharacteristic).length === 0
    ) {
      ancestry.selectedCharacteristic = characteristicTrait;
    }
  }
  cleaned.ancestry = ancestry;
}

export function stripDeprecatedCharacterSaveKeys(cleaned: Record<string, unknown>): void {
  for (const key of DEPRECATED_RELATIONAL_SAVE_KEYS) {
    delete cleaned[key];
  }
}

/** Matches `characterCreateSchema.clientRequestId` (uuid). */
const CLIENT_REQUEST_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** True when `value` is a uuid the create route will accept as `clientRequestId`. */
export function isClientRequestId(value: unknown): value is string {
  return typeof value === 'string' && CLIENT_REQUEST_ID_RE.test(value);
}

/**
 * Persistable remainder — never write a debt onto the character.
 * Display / rail keep the signed value; Guided `build-character`, Advanced
 * `getCharacter`, and `prepareCharacterForSave` (when `currency` is present)
 * floor here (TASK-739 / TASK-749).
 */
export function clampSavedCurrency(remaining: number): number {
  return Math.max(0, remaining);
}

/**
 * Reuse a persisted idempotency key, or mint a new one. Creators persist this on the
 * draft so a reload-then-retry still hits the same row (TASK-738 AC 3).
 */
export function resolveClientRequestId(existing: unknown): string {
  return isClientRequestId(existing) ? existing : crypto.randomUUID();
}

function isUncertainCreateOutcome(err: unknown): boolean {
  if (isApiError(err)) return false;
  if (
    typeof DOMException !== 'undefined' &&
    err instanceof DOMException &&
    err.name === 'AbortError'
  ) {
    return true;
  }
  if (err instanceof TypeError) return true;
  if (
    err &&
    typeof err === 'object' &&
    'name' in err &&
    (err as { name: string }).name === 'AbortError'
  ) {
    return true;
  }
  return /failed to fetch|networkerror|load failed|aborted/i.test(getErrorMessage(err, ''));
}

/**
 * Player-facing create failure. Validation 400s keep the server message. 500s and other
 * confirmed server failures do not mention My Characters / duplicates. Network/abort
 * after the POST may already have a row — only then append the retry hint (TASK-754).
 */
export function formatCharacterCreateFailureMessage(
  err: unknown,
  copy: { saveFailed: string; saveRetryHint: string },
): string {
  if (isApiError(err)) {
    if (err.status === 400) return err.message.trim() || copy.saveFailed;
    if (err.status >= 500) return copy.saveFailed;
    return err.message.trim() || copy.saveFailed;
  }
  if (isUncertainCreateOutcome(err)) {
    return `${copy.saveFailed} ${copy.saveRetryHint}`;
  }
  const message = getErrorMessage(err, copy.saveFailed).trim();
  return message || copy.saveFailed;
}

export function prepareCharacterForSave(
  data: Partial<Character>,
  options?: { storedDocument?: Record<string, unknown> | null },
): Record<string, unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, createdAt, updatedAt, ...dataToSave } = data;

  const cleaned = {
    ...stripClientRulesVersion({ ...dataToSave } as Record<string, unknown>),
  } as Record<string, unknown>;
  delete cleaned._displayFeats;
  delete cleaned.allTraits;
  delete cleaned.defenses;
  delete cleaned.defenseBonuses;
  migrateDeprecatedAncestryTraitFields(cleaned, options?.storedDocument);
  stripDeprecatedCharacterSaveKeys(cleaned);

  // Same sparse Temp Modifier contract as cleanForSave (ADR-0006).
  // JSON null is a dirty-key clear (86e3juw04) and must survive this normalize.
  if (cleaned.tempModifiers !== null && cleaned.tempModifiers !== undefined) {
    const normalized = normalizeTempModifiers(
      cleaned.tempModifiers as CharacterTempModifiers | undefined,
    );
    if (normalized) cleaned.tempModifiers = normalized;
    else delete cleaned.tempModifiers;
  }

  // Canonical field names + strip legacy aliases (TASK-663)
  normalizeCharacterForSave(cleaned);
  leanCharacterArrayFieldsForRelationalSave(cleaned);

  if (typeof cleaned.currency === 'number' && Number.isFinite(cleaned.currency)) {
    cleaned.currency = clampSavedCurrency(cleaned.currency);
  }

  cleaned.updatedAt = new Date().toISOString();
  return removeUndefined(cleaned);
}

export function prepareCharacterForCreate(data: Partial<Character>): Record<string, unknown> {
  const cleaned = prepareCharacterForSave(data);
  cleaned.createdAt = new Date().toISOString();
  // Routing metadata lives on `characters.client_request_id`, not in the character document.
  delete cleaned.clientRequestId;
  return cleaned;
}
