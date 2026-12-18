/**
 * Rules-version helpers for save/load display.
 * Postgres stamps `rules_version` on write; these helpers never choose a write value.
 */

export const FALLBACK_RULES_VERSION = 'soc-v1' as const;

/** Trimmed non-empty version, or the launch fallback for legacy/guest reads. */
export function resolveRulesVersion(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed) return trimmed;
  }
  return FALLBACK_RULES_VERSION;
}

/** Drop client-supplied stamp keys so they cannot mutate the DB column or JSONB payload. */
export function stripClientRulesVersion<T extends Record<string, unknown>>(
  obj: T,
): Omit<T, 'rulesVersion' | 'rules_version'> {
  const rest = { ...obj };
  delete rest.rulesVersion;
  delete rest.rules_version;
  return rest;
}
