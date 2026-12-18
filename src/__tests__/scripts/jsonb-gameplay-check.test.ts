import { describe, expect, it } from 'vitest';
import { checkMigrationSql } from '../../../scripts/check-no-new-jsonb-gameplay-columns.mjs';

function expectCaught(sql: string) {
  expect(checkMigrationSql(sql, 'test.sql').length).toBeGreaterThan(0);
}

function expectClean(sql: string) {
  expect(checkMigrationSql(sql, 'test.sql')).toEqual([]);
}

describe('jsonb gameplay check — Critic bypass regressions', () => {
  it('catches ALTER TABLE IF EXISTS ADD COLUMN jsonb', () => {
    expectCaught('ALTER TABLE IF EXISTS characters ADD COLUMN blob jsonb;');
  });

  it('catches CREATE TABLE (cols) AS SELECT with jsonb cast', () => {
    expectCaught(`CREATE TABLE public.foo (a, b) AS SELECT 1, '{}'::jsonb;`);
  });

  it('catches CREATE TABLE WITH (...) AS SELECT jsonb', () => {
    expectCaught(
      `CREATE TABLE public.foo WITH (fillfactor=70) AS SELECT '{}'::jsonb AS payload;`,
    );
  });

  it('catches quoted json/jsonb type names on gameplay tables', () => {
    expectCaught(`CREATE TABLE public.characters (id uuid, payload "jsonb");`);
    expectCaught(`CREATE TABLE public.characters (notes "pg_catalog"."jsonb");`);
    expectCaught(`CREATE TABLE public.items (meta "json");`);
    expectCaught(`CREATE DOMAIN escape_blob AS "jsonb";`);
  });

  it('catches CREATE TABLE when LIKE is not the first column element', () => {
    expectCaught(`CREATE TABLE public.foo (id uuid, LIKE characters INCLUDING ALL);`);
  });

  it('catches dynamic SQL in single-quoted DO body', () => {
    expectCaught(
      `DO 'BEGIN EXECUTE ''ALTER TABLE characters ADD COLUMN x jsonb''; END;';`,
    );
  });

  it('catches dynamic SQL in single-quoted CREATE FUNCTION body', () => {
    expectCaught(`
      CREATE FUNCTION public.bad() RETURNS void
      LANGUAGE plpgsql AS 'BEGIN EXECUTE ''ALTER TABLE characters ADD COLUMN x jsonb''; END;';
    `);
  });

  it('catches EXECUTE ... USING before semicolon', () => {
    expectCaught(
      `DO $$ BEGIN EXECUTE 'ALTER TABLE characters ADD COLUMN x jsonb' USING 1; END $$;`,
    );
  });

  it('catches EXECUTE E-prefix escape-string syntax', () => {
    expectCaught(
      `DO $$ BEGIN EXECUTE E'ALTER TABLE characters ADD COLUMN x jsonb'; END $$;`,
    );
  });

  it('does not false-positive ADD COLUMN json typed as text', () => {
    expectClean('ALTER TABLE characters ADD COLUMN json text;');
  });
});