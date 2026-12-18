/** Functional admin wording for the M4 numeric publish guard (SQLSTATE PGR01). */
export const RULES_PUBLISH_GUARD_MESSAGE =
  'Number or rules changes are locked until players can accept or defer rules updates. Text and typo fixes can still be saved.';

export function isRulesPublishGuardError(
  error: { code?: string | undefined; message?: string | undefined } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === 'PGR01') return true;
  return typeof error.message === 'string' && error.message.startsWith('RULES_PUBLISH_GUARD:');
}
