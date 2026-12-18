import type { CoreRulesMap } from '@/types/core-rules';

function armamentProficiencyTableUsable(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  const table = (value as { table?: unknown }).table;
  return Array.isArray(table) && table.length > 0;
}

/**
 * Merge DB `core_rules` over fallback defaults. DB wins per category when present.
 * ARMAMENT_PROFICIENCY: an empty or missing table keeps fallback (avoids render throws).
 */
export function mergeCoreRules(
  dbRules: Record<string, unknown>,
  fallback: CoreRulesMap,
): CoreRulesMap {
  const merged: Record<string, unknown> = { ...fallback };
  for (const key of Object.keys(fallback)) {
    const dbValue = dbRules[key];
    if (!dbValue) continue;
    if (key === 'ARMAMENT_PROFICIENCY') {
      if (armamentProficiencyTableUsable(dbValue)) {
        merged[key] = dbValue;
      } else {
        console.warn(
          '[mergeCoreRules] Keeping fallback for ARMAMENT_PROFICIENCY: DB category has missing or empty table.',
        );
      }
      continue;
    }
    merged[key] = dbValue;
  }
  return merged as unknown as CoreRulesMap;
}
