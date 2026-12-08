import { describe, expect, it } from 'vitest';
import { buildAdminUsersIlikePattern, buildAdminUsersOrFilter } from './admin-users-search';

describe('admin-users-search', () => {
  it('quotes commas and parens in ilike patterns', () => {
    expect(buildAdminUsersIlikePattern('Doe, Jane')).toBe('"%Doe, Jane%"');
    expect(buildAdminUsersIlikePattern('a"b')).toBe('"%a\\"b%"');
    expect(buildAdminUsersIlikePattern('(test)')).toBe('"%(test)%"');
  });

  it('buildAdminUsersOrFilter quotes literals and includes role.in when labels match', () => {
    const filter = buildAdminUsersOrFilter('Doe, Jane');
    expect(filter).toContain('display_name.ilike."%Doe, Jane%"');
    expect(filter).not.toMatch(/display_name\.ilike\.%Doe, Jane%/);
    expect(filter).toContain('email.ilike."%Doe, Jane%"');

    const roleFilter = buildAdminUsersOrFilter('admin');
    expect(roleFilter).toContain('role.in.(admin)');
    expect(roleFilter).toContain('id.ilike.');
  });
});
