/**
 * Partial recovery splits total quarters in half when Health and Energy are both full.
 */

export function halfRecoveryQuarters(totalQuarters: number): number {
  return Math.floor(totalQuarters / 2);
}
