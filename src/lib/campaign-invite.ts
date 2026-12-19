/**
 * Campaign invite codes
 * =====================
 * Invite codes are 8 chars from ALPHANUMERIC (no I, O, 0, 1).
 */

/** Same charset as server generation + API validation */
const INVITE_CODE_CHARS = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

/**
 * Normalize pasted codes: remove spaces/dashes, uppercase.
 * Does not validate length/charset — use isValidInviteCodeFormat after.
 */
export function normalizeInviteCodeInput(raw: string | undefined): string {
  return (raw ?? '').replace(/[\s-]/g, '').trim().toUpperCase();
}

export function isValidInviteCodeFormat(code: string): boolean {
  return code.length === 8 && INVITE_CODE_CHARS.test(code);
}

/** Join-tab field filter: uppercase, strip spaces/dashes and disallowed chars, max 8. */
export function sanitizeInviteCodeField(raw: string | undefined): string {
  return (raw ?? '')
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g, '')
    .slice(0, 8);
}

/** Relative Join Campaign URL with the invite code prefilled. */
export function buildCampaignInviteJoinPath(code: string): string {
  return `/campaigns?tab=join&code=${code}`;
}

/** Absolute invite URL for copy/share. Origin comes from `window.location.origin`. */
export function buildCampaignInviteJoinUrl(origin: string, code: string): string {
  return `${origin}${buildCampaignInviteJoinPath(code)}`;
}
