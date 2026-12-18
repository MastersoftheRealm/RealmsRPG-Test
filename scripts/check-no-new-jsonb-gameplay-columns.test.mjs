import { describe, expect, it } from 'vitest';
import { checkMigrationSql } from './check-no-new-jsonb-gameplay-columns.mjs';

function fails(sql) {
  expect(checkMigrationSql(sql, 'test.sql').length).toBeGreaterThan(0);
}

function passes(sql) {
  expect(checkMigrationSql(sql, 'test.sql')).toEqual([]);
}

describe('checkMigrationSql — CREATE TABLE json/jsonb', () => {
  it('fails jsonb on gameplay table', () => {
    fails(`CREATE TABLE public.characters (id uuid, extra jsonb);`);
  });

  it('fails json on gameplay table', () => {
    fails(`CREATE TABLE characters (id uuid, meta json);`);
  });

  it('fails jsonb[] and pg_catalog.jsonb', () => {
    fails(`CREATE TABLE public.items (tags jsonb[], blob pg_catalog.jsonb);`);
  });

  it('passes jsonb on user_profiles allowlist', () => {
    passes(`CREATE TABLE public.user_profiles (prefs jsonb);`);
  });

  it('passes jsonb on admin_role_audit allowlist', () => {
    passes(`CREATE TABLE admin_role_audit (detail jsonb);`);
  });

  it('fails jsonb on role_policies (not allowlisted)', () => {
    fails(`CREATE TABLE public.role_policies (rules jsonb);`);
  });

  it('decodes quoted identifiers on gameplay tables', () => {
    fails(`CREATE TABLE "public"."characters" (id uuid, "notes" jsonb);`);
    fails(`CREATE TABLE "Characters" (id uuid, payload json);`);
  });

  it('passes clean relational columns and jsonb only in comments', () => {
    passes(`
      -- future: avoid jsonb in gameplay tables
      CREATE TABLE public.encounters (
        id uuid PRIMARY KEY,
        title text NOT NULL,
        round integer DEFAULT 0,
        created_at timestamptz
      );
    `);
  });
});

describe('checkMigrationSql — ALTER TABLE', () => {
  it('fails ADD COLUMN jsonb', () => {
    fails(`ALTER TABLE characters ADD COLUMN extra jsonb;`);
  });

  it('fails ALTER COLUMN TYPE jsonb', () => {
    fails(`ALTER TABLE public.characters ALTER COLUMN notes TYPE jsonb USING notes::jsonb;`);
  });
});

describe('checkMigrationSql — unverifiable DDL', () => {
  it('fails CREATE TABLE AS', () => {
    fails(`CREATE TABLE public.clone_characters AS SELECT * FROM characters;`);
  });

  it('fails SELECT INTO', () => {
    fails(`SELECT id, name INTO public.staging_chars FROM characters;`);
  });

  it('fails CREATE TABLE LIKE', () => {
    fails(`CREATE TABLE public.char_copy (LIKE characters INCLUDING ALL);`);
  });

  it('fails INHERITS', () => {
    fails(`CREATE TABLE public.special_char () INHERITS (characters);`);
  });

  it('fails PARTITION OF', () => {
    fails(`CREATE TABLE public.chars_p1 PARTITION OF characters FOR VALUES IN ('a');`);
  });
});

describe('checkMigrationSql — dynamic SQL', () => {
  it('fails EXECUTE in DO block', () => {
    fails(`
      DO $$ BEGIN
        EXECUTE 'ALTER TABLE characters ADD COLUMN x jsonb';
      END $$;
    `);
  });

  it('fails EXECUTE in CREATE FUNCTION body', () => {
    fails(`
      CREATE OR REPLACE FUNCTION public.bad_migrate() RETURNS void
      LANGUAGE plpgsql AS $$
      BEGIN
        EXECUTE 'ALTER TABLE characters ADD COLUMN x jsonb';
      END;
      $$;
    `);
  });
});

describe('checkMigrationSql — DOMAIN and TYPE', () => {
  it('fails CREATE DOMAIN as jsonb', () => {
    fails(`CREATE DOMAIN my_blob AS jsonb;`);
  });

  it('fails CREATE TYPE with jsonb field', () => {
    fails(`CREATE TYPE my_rec AS (payload jsonb, id uuid);`);
  });
});
