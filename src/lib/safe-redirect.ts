const AUTH_ONLY_PATHS = ['/login', '/register', '/forgot-password', '/reset-password'];
const GUEST_TRANSFER_SUPPRESSED_PATHS = [...AUTH_ONLY_PATHS, '/auth/confirm'];
/** Email confirm may land on reset-password; post-login returnTo still cannot. */
const AUTH_EMAIL_NEXT_BLOCKED_PATHS = ['/login', '/register', '/forgot-password'];

/**
 * Sanitize a post-auth redirect path. Allows same-origin relative paths only.
 * Rejects protocol-relative URLs, external URLs, and embedded schemes.
 */
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;

function sanitizeRelativePath(
  path: string | null | undefined,
  fallback: string,
  blockedPaths: readonly string[],
): string {
  if (path == null || typeof path !== 'string') return fallback;

  const trimmed = path.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//')) return fallback;
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return fallback;
  }
  if (decoded.includes('\\') || /%5[cC]/.test(trimmed)) return fallback;
  if (CONTROL_CHAR_RE.test(trimmed)) return fallback;
  if (/^\/[^/]*:/i.test(trimmed)) return fallback;
  if (trimmed.includes('://')) return fallback;

  const pathOnly = trimmed.split('?')[0]?.split('#')[0] ?? trimmed;
  if (blockedPaths.includes(pathOnly)) return fallback;

  const siteOrigin = (() => {
    try {
      return new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'http://localhost:3000').origin;
    } catch {
      return 'http://localhost:3000';
    }
  })();
  try {
    const resolved = new URL(trimmed, siteOrigin);
    if (resolved.origin !== siteOrigin) return fallback;
  } catch {
    return fallback;
  }

  return trimmed;
}

export function sanitizeRedirectPath(path: string | null | undefined, fallback = '/'): string {
  return sanitizeRelativePath(path, fallback, AUTH_ONLY_PATHS);
}

/** Safe `next` for `/auth/confirm`, including the password-recovery landing page. */
export function sanitizeAuthConfirmNext(path: string | null | undefined, fallback = '/'): string {
  return sanitizeRelativePath(path, fallback, AUTH_EMAIL_NEXT_BLOCKED_PATHS);
}

/** Auth and recovery screens must stay usable; do not cover them with the transfer dialog. */
export function isGuestTransferSuppressedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const pathOnly = pathname.split('?')[0]?.split('#')[0] ?? pathname;
  return GUEST_TRANSFER_SUPPRESSED_PATHS.includes(pathOnly);
}

/** Safe `/login` URL with optional post-auth `returnTo` (allowlisted via {@link sanitizeRedirectPath}). */
export function buildLoginRedirectUrl(destinationPath?: string | null): string {
  const safe = sanitizeRedirectPath(destinationPath, '/');
  if (safe === '/') return '/login';
  return `/login?returnTo=${encodeURIComponent(safe)}`;
}

/** Safe `/register` URL with optional post-auth `returnTo` (allowlisted via {@link sanitizeRedirectPath}). */
export function buildRegisterRedirectUrl(destinationPath?: string | null): string {
  const safe = sanitizeRedirectPath(destinationPath, '/');
  if (safe === '/') return '/register';
  return `/register?returnTo=${encodeURIComponent(safe)}`;
}
