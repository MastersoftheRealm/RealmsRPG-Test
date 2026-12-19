import { buildLoginRedirectUrl, sanitizeRedirectPath } from '@/lib/safe-redirect';

/** Path + query written to sessionStorage before header login navigation. */
export function loginRedirectSessionDestination(pathname: string, search: string): string {
  return `${pathname || '/'}${search}`;
}

/** Client and edge sign-in redirect with the same post-auth allowlist. */
export function buildProtectedRouteLoginUrl(pathname: string, search: string): string {
  const query = search ? (search.startsWith('?') ? search : `?${search}`) : '';
  const destination = sanitizeRedirectPath(`${pathname || '/'}${query}`);
  return buildLoginRedirectUrl(destination);
}
