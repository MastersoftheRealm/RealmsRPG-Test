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

describe('checkMigrationSql — Critic Postgres 17 bypass regressions', () => {
  it('catches ALTER TABLE IF EXISTS ADD COLUMN jsonb', () => {
    fails('ALTER TABLE IF EXISTS characters ADD COLUMN blob jsonb;');
  });

  it('catches CREATE TABLE (cols) AS SELECT with jsonb cast', () => {
    fails(`CREATE TABLE public.foo (a, b) AS SELECT 1, '{}'::jsonb;`);
  });

  it('catches CREATE TABLE WITH (...) AS SELECT jsonb', () => {
    fails(`CREATE TABLE public.foo WITH (fillfactor=70) AS SELECT '{}'::jsonb AS payload;`);
  });

  it('catches quoted json/jsonb type names and CREATE DOMAIN AS quoted jsonb', () => {
    fails(`CREATE TABLE public.characters (id uuid, payload "jsonb");`);
    fails(`CREATE TABLE public.characters (notes "pg_catalog"."jsonb");`);
    fails(`CREATE TABLE public.items (meta "json");`);
    fails(`CREATE DOMAIN escape_blob AS "jsonb";`);
  });

  it('catches CREATE TABLE when LIKE is not the first column element', () => {
    fails(`CREATE TABLE public.foo (id uuid, LIKE characters INCLUDING ALL);`);
  });

  it('catches dynamic SQL in single-quoted DO body', () => {
    fails(`DO 'BEGIN EXECUTE ''ALTER TABLE characters ADD COLUMN x jsonb''; END;';`);
  });

  it('catches dynamic SQL in single-quoted CREATE FUNCTION body', () => {
    fails(`
      CREATE FUNCTION public.bad() RETURNS void
      LANGUAGE plpgsql AS 'BEGIN EXECUTE ''ALTER TABLE characters ADD COLUMN x jsonb''; END;';
    `);
  });

  it('catches EXECUTE ... USING before semicolon', () => {
    fails(`DO $$ BEGIN EXECUTE 'ALTER TABLE characters ADD COLUMN x jsonb' USING 1; END $$;`);
  });

  it('catches EXECUTE E-prefix escape-string syntax', () => {
    fails(`DO $$ BEGIN EXECUTE E'ALTER TABLE characters ADD COLUMN x jsonb'; END $$;`);
  });

  it('does not false-positive ADD COLUMN json typed as text', () => {
    passes('ALTER TABLE characters ADD COLUMN json text;');
  });
});

describe('checkMigrationSql — Critic PL/pgSQL and multi-action regressions', () => {
  it('catches static ALTER inside dollar DO body', () => {
    fails(`DO $$ BEGIN ALTER TABLE public.characters ADD COLUMN b jsonb; END $$;`);
  });

  it('catches static ALTER inside DECLARE ... BEGIN DO body', () => {
    fails(`
      DO $$
      DECLARE x int;
      BEGIN
        ALTER TABLE public.characters ADD COLUMN b jsonb;
      END $$;
    `);
  });

  it('catches static CREATE TABLE inside DO body', () => {
    fails(`DO $$ BEGIN CREATE TABLE public.bad (payload jsonb); END $$;`);
  });

  it('catches static DDL inside CREATE PROCEDURE body', () => {
    fails(`
      CREATE PROCEDURE public.bad() LANGUAGE plpgsql AS $$
      BEGIN
        ALTER TABLE public.characters ADD COLUMN b jsonb;
      END;
      $$;
    `);
  });

  it('catches multi-action ALTER TABLE with jsonb on later ADD COLUMN', () => {
    fails(`ALTER TABLE public.characters ADD COLUMN a text, ADD COLUMN b jsonb;`);
    fails(`ALTER TABLE public.characters DROP COLUMN a, ADD COLUMN b jsonb;`);
    fails(
      `ALTER TABLE public.characters ADD CONSTRAINT characters_pkey PRIMARY KEY (id), ADD COLUMN b jsonb;`,
    );
  });

  it('catches quoted pg_catalog json types on ALTER COLUMN TYPE and CREATE DOMAIN', () => {
    fails(`ALTER TABLE public.characters ALTER COLUMN c TYPE "pg_catalog"."jsonb";`);
    fails(`CREATE DOMAIN d AS "pg_catalog"."jsonb";`);
  });

  it('catches EXECUTE format and concatenated EXECUTE strings', () => {
    fails(
      `DO $$ BEGIN EXECUTE format('ALTER TABLE characters ADD COLUMN x jsonb'); END $$;`,
    );
    fails(
      `DO $$ BEGIN EXECUTE 'ALTER TABLE char' || 'acters ADD COLUMN x jsonb'; END $$;`,
    );
  });

  it('catches EXECUTE format with %I and %s placeholders substituted', () => {
    fails(
      `DO $$ BEGIN EXECUTE format('ALTER TABLE %I ADD COLUMN x jsonb', 'characters'); END $$;`,
    );
    fails(
      `DO $$ BEGIN EXECUTE format('ALTER TABLE %s ADD COLUMN x jsonb', 'characters'); END $$;`,
    );
    fails(
      `DO $$ BEGIN EXECUTE format('ALTER TABLE %I.%I ADD COLUMN x jsonb', 'public', 'characters'); END $$;`,
    );
    fails(
      `DO $$ BEGIN EXECUTE format('ALTER TABLE public.%I ADD COLUMN x jsonb', 'characters'); END $$;`,
    );
    fails(
      `DO $$ BEGIN EXECUTE format('CREATE TABLE %I (payload jsonb)', 'characters'); END $$;`,
    );
    fails(
      `DO $$ BEGIN EXECUTE format('ALTER TABLE %I ADD COLUMN x jsonb'); END $$;`,
    );
  });
});

describe('checkMigrationSql — PL/pgSQL locals and TEMP tables', () => {
  it('passes SELECT INTO local variables inside dollar-quoted function bodies', () => {
    passes(`
      CREATE FUNCTION public.rules_mechanical_projection(p_table text, p_row jsonb)
      RETURNS jsonb LANGUAGE plpgsql AS $$
      DECLARE
        projected jsonb;
        current_projection jsonb;
      BEGIN
        SELECT coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
          INTO projected
        FROM (SELECT 'a'::text AS s) q;
        SELECT p_row INTO current_projection;
        RETURN projected;
      END;
      $$;
    `);
  });

  it('passes SELECT INTO local variables inside DO bodies', () => {
    passes(`
      DO $$
      DECLARE
        projected jsonb;
      BEGIN
        SELECT '{}'::jsonb INTO projected;
      END $$;
    `);
  });

  it('passes CREATE TEMP TABLE with a jsonb column', () => {
    passes(`
      CREATE TEMP TABLE IF NOT EXISTS rules_guard_levels_before (
        archetype_id text NOT NULL,
        level integer NOT NULL,
        projection jsonb NOT NULL
      ) ON COMMIT DROP;
    `);
    passes(`CREATE TEMPORARY TABLE scratch (payload jsonb);`);
    passes(`CREATE GLOBAL TEMP TABLE scratch (payload json);`);
  });

  it('passes CREATE TEMP TABLE inside a dollar-quoted function body', () => {
    passes(`
      CREATE FUNCTION public.track_archetype_level_guard() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        CREATE TEMP TABLE IF NOT EXISTS rules_guard_levels_before (
          archetype_id text NOT NULL,
          level integer NOT NULL,
          projection jsonb NOT NULL
        ) ON COMMIT DROP;
        RETURN NEW;
      END;
      $$;
    `);
  });

  it('still fails permanent CREATE TABLE jsonb after the TEMP skip', () => {
    fails(`CREATE TABLE public.characters (id uuid, extra jsonb);`);
    fails(`CREATE UNLOGGED TABLE public.characters (id uuid, extra jsonb);`);
    fails(`DO $$ BEGIN CREATE TABLE public.bad (payload jsonb); END $$;`);
  });

  it('still fails top-level SELECT INTO a public table', () => {
    fails(`SELECT id, name INTO public.staging_chars FROM characters;`);
    fails(`SELECT id, name INTO staging_chars FROM characters;`);
  });

  it('still fails EXECUTE of SELECT INTO a public table from a function body', () => {
    fails(`
      CREATE FUNCTION public.bad_clone() RETURNS void
      LANGUAGE plpgsql AS $$
      BEGIN
        EXECUTE 'SELECT id, name INTO public.staging_chars FROM characters';
      END;
      $$;
    `);
  });

  it('still fails ALTER TABLE ADD COLUMN jsonb inside a function body', () => {
    fails(`
      CREATE FUNCTION public.bad_alter() RETURNS void
      LANGUAGE plpgsql AS $$
      BEGIN
        ALTER TABLE public.characters ADD COLUMN extra jsonb;
      END;
      $$;
    `);
  });

  it('fails LANGUAGE sql SELECT INTO a public table, with LANGUAGE before or after the body', () => {
    fails(`
      CREATE FUNCTION public.bad_sql_clone() RETURNS void
      LANGUAGE sql AS $$
        SELECT id, name INTO public.staging_chars FROM characters;
      $$;
    `);
    fails(`
      CREATE FUNCTION public.bad_sql_clone_after() RETURNS void
      AS $$
        SELECT id, name INTO public.staging_chars FROM characters;
      $$ LANGUAGE sql;
    `);
    fails(`
      CREATE PROCEDURE public.bad_sql_proc()
      LANGUAGE sql AS $$
        SELECT id, name INTO public.staging_chars FROM characters;
      $$;
    `);
    fails(`
      DO LANGUAGE sql $$
        SELECT id, name INTO public.staging_chars FROM characters;
      $$;
    `);
    fails(`
      DO $$
        SELECT id, name INTO public.staging_chars FROM characters;
      $$ LANGUAGE sql;
    `);
  });

  it('passes LANGUAGE plpgsql SELECT INTO locals, with LANGUAGE before or after the body', () => {
    passes(`
      CREATE FUNCTION public.ok_plpgsql_after() RETURNS jsonb
      AS $$
      DECLARE
        projected jsonb;
      BEGIN
        SELECT '{}'::jsonb INTO projected;
        RETURN projected;
      END;
      $$ LANGUAGE plpgsql;
    `);
    passes(`
      CREATE FUNCTION public.ok_plpgsql_before() RETURNS jsonb
      LANGUAGE plpgsql AS $$
      DECLARE
        projected jsonb;
      BEGIN
        SELECT '{}'::jsonb INTO projected;
        RETURN projected;
      END;
      $$;
    `);
  });
});
