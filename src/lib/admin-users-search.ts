/**
 * Admin user directory search — PostgREST filter builder and role label matching.
 */

import type { UserRole } from '@/lib/role-limits';
import { ROLE_LABELS, formatRoleLabel } from '@/lib/role-quota-messages';
import { escapeIlikePattern } from '@/lib/ilike-pattern';

/** Escape `\` and `"` for a double-quoted PostgREST filter literal. */
function quotePostgrestFilterValue(value: string): string {
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

/** Build a quoted `ilike` pattern (`%search%`) with wildcards escaped for the pattern body. */
export function buildAdminUsersIlikePattern(search: string): string {
  const escaped = escapeIlikePattern(search);
  return quotePostgrestFilterValue(`%${escaped}%`);
}

const ADMIN_USER_ROLES = Object.keys(ROLE_LABELS) as UserRole[];

/** Roles whose display label matches the query (same semantics as the pre-server-search admin UI). */
export function rolesMatchingAdminUserSearchQuery(search: string): UserRole[] {
  const q = search.trim().toLowerCase();
  if (!q) return [];
  return ADMIN_USER_ROLES.filter((role) => formatRoleLabel(role).toLowerCase().includes(q));
}

/** PostgREST `.or(...)` filter for admin user search across text fields, user id, and role labels. */
export function buildAdminUsersOrFilter(search: string): string {
  const pattern = buildAdminUsersIlikePattern(search);
  const clauses = [
    `username.ilike.${pattern}`,
    `username_display.ilike.${pattern}`,
    `email.ilike.${pattern}`,
    `display_name.ilike.${pattern}`,
    `id.ilike.${pattern}`,
  ];
  const roles = rolesMatchingAdminUserSearchQuery(search);
  if (roles.length > 0) {
    clauses.push(`role.in.(${roles.join(',')})`);
  }
  return clauses.join(',');
}
