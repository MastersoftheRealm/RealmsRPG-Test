import { describe, expect, it } from 'vitest';
import {
  findUnsafeCurrentSettingBooleanAssignments,
  scanRepoSqlForUnsafeCurrentSettingBoolean,
} from './lib/sql-current-setting-boolean-check.mjs';

describe('sql current_setting boolean assignments', () => {
  it('flags boolean := current_setting(...) = ... without coalesce', () => {
    const buggy = `DECLARE
  v_skip_inventory boolean;
BEGIN
  v_skip_inventory := current_setting('app.skip_inventory_full_sync', true) = 'on';
END;`;
    const hits = findUnsafeCurrentSettingBooleanAssignments(buggy, 'fixture.sql');
    expect(hits).toHaveLength(1);
    expect(hits[0].line).toBe(4);
  });

  it('allows coalesce-wrapped current_setting before comparison', () => {
    const fixed = `v_skip_inventory := coalesce(current_setting('app.skip_inventory_full_sync', true), '') = 'on';`;
    expect(findUnsafeCurrentSettingBooleanAssignments(fixed, 'fixture.sql')).toEqual([]);
  });

  it('allows text holders that store the raw setting value', () => {
    const safe = `v_skip_sync := current_setting('app.skip_inventory_full_sync', true);`;
    expect(findUnsafeCurrentSettingBooleanAssignments(safe, 'fixture.sql')).toEqual([]);
  });

  it('repo SQL has no unsafe current_setting boolean assignments', () => {
    const violations = scanRepoSqlForUnsafeCurrentSettingBoolean();
    expect(violations).toEqual([]);
  });
});
