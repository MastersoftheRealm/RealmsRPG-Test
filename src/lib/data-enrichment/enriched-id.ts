/**
 * Id shown on the sheet for remove/equip handlers: keep the character's stored id when present,
 * otherwise use the library or codex row id from the name/id match.
 */
export function enrichedRefId(
  ref: string | { id?: string | number | undefined },
  matchedId: string,
): string {
  if (typeof ref === 'object' && ref.id != null) {
    return String(ref.id);
  }
  return matchedId;
}
