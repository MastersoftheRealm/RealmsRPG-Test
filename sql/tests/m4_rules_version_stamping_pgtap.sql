-- M4 rules_version stamping: columns, trigger, ACLs, spoof, immutability (local stack only).
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;

SELECT plan(27);

-- ---------------------------------------------------------------------------
-- Schema: all 16 save tables
-- ---------------------------------------------------------------------------
SELECT is(
  (
    SELECT count(*)::int
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name = 'rules_version'
      AND table_name IN (
        'characters',
        'user_powers',
        'user_techniques',
        'user_empowered_techniques',
        'user_items',
        'user_enhanced_items',
        'user_creatures',
        'user_species',
        'encounters',
        'crafting_sessions',
        'official_powers',
        'official_techniques',
        'official_empowered_techniques',
        'official_items',
        'official_enhanced_items',
        'official_creatures'
      )
      AND data_type = 'text'
      AND is_nullable = 'NO'
      AND column_default LIKE '%soc-v1%'
  ),
  16,
  'all 16 save tables have rules_version text NOT NULL DEFAULT soc-v1'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_class r ON r.oid = c.confrelid
    WHERE n.nspname = 'public'
      AND c.contype = 'f'
      AND r.relname = 'rules_releases'
      AND t.relname IN (
        'characters',
        'user_powers',
        'user_techniques',
        'user_empowered_techniques',
        'user_items',
        'user_enhanced_items',
        'user_creatures',
        'user_species',
        'encounters',
        'crafting_sessions',
        'official_powers',
        'official_techniques',
        'official_empowered_techniques',
        'official_items',
        'official_enhanced_items',
        'official_creatures'
      )
  ),
  16,
  'all 16 save tables FK rules_version to rules_releases(version)'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE n.nspname = 'public'
      AND NOT t.tgisinternal
      AND p.proname = 'enforce_rules_version_stamp'
      AND c.relname IN (
        'characters',
        'user_powers',
        'user_techniques',
        'user_empowered_techniques',
        'user_items',
        'user_enhanced_items',
        'user_creatures',
        'user_species',
        'encounters',
        'crafting_sessions',
        'official_powers',
        'official_techniques',
        'official_empowered_techniques',
        'official_items',
        'official_enhanced_items',
        'official_creatures'
      )
  ),
  16,
  'enforce_rules_version_stamp is attached to all 16 save tables'
);

SELECT is(
  public.active_rules_version(),
  'soc-v1',
  'active_rules_version returns soc-v1 at baseline'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.active_rules_version()', 'EXECUTE'),
  'anon cannot EXECUTE active_rules_version'
);
SELECT ok(
  has_function_privilege('authenticated', 'public.active_rules_version()', 'EXECUTE'),
  'authenticated can EXECUTE active_rules_version'
);
SELECT ok(
  has_function_privilege('service_role', 'public.active_rules_version()', 'EXECUTE'),
  'service_role can EXECUTE active_rules_version'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.enforce_rules_version_stamp()', 'EXECUTE'),
  'anon cannot EXECUTE enforce_rules_version_stamp'
);
SELECT ok(
  has_function_privilege('authenticated', 'public.enforce_rules_version_stamp()', 'EXECUTE'),
  'authenticated can EXECUTE enforce_rules_version_stamp'
);
SELECT ok(
  has_function_privilege('service_role', 'public.enforce_rules_version_stamp()', 'EXECUTE'),
  'service_role can EXECUTE enforce_rules_version_stamp'
);

-- FK still rejects a bogus version when only the stamp trigger is disabled.
-- Do not use session_replication_role = replica: that also skips FK triggers.
ALTER TABLE public.user_powers DISABLE TRIGGER user_powers_enforce_rules_version_stamp;
SELECT throws_ok(
  $q$
    INSERT INTO public.user_powers (id, user_id, name, rules_version)
    VALUES ('m4-fk-bogus', '21000000-0000-4000-8000-000000000001', 'FK probe', 'bogus-v99');
  $q$,
  '23503',
  NULL,
  'FK rejects bogus-v99 when the stamp trigger is bypassed'
);
ALTER TABLE public.user_powers ENABLE TRIGGER user_powers_enforce_rules_version_stamp;

-- ---------------------------------------------------------------------------
-- Authenticated spoof + inserts under soc-v1
-- ---------------------------------------------------------------------------
SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config(
        'request.jwt.claims',
        '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}',
        true
      );
      SET LOCAL ROLE authenticated;
      PERFORM public.create_character_relational(
        'm4-char-soc-v1',
        jsonb_build_object('name', 'M4 Hero', 'level', 1),
        NULL
      );
      INSERT INTO public.user_powers (id, user_id, name, rules_version)
      VALUES (
        'm4-power-soc-v1',
        '21000000-0000-4000-8000-000000000001',
        'Spoof power',
        'bogus-v99'
      );
      INSERT INTO public.encounters (id, user_id, data, name, rules_version)
      VALUES (
        'm4-enc-soc-v1',
        '21000000-0000-4000-8000-000000000001',
        '{"name":"Spoof encounter"}'::jsonb,
        'Spoof encounter',
        'bogus-v99'
      );
      INSERT INTO public.crafting_sessions (id, user_id, data, status, rules_version)
      VALUES (
        'a1000000-0000-4000-8000-000000000001'::uuid,
        '21000000-0000-4000-8000-000000000001',
        '{"status":"planned"}'::jsonb,
        'planned',
        'bogus-v99'
      );
    END;
    $do$;
  $q$,
  'authenticated inserts character, power, encounter, and crafting session'
);
RESET ROLE;

SELECT is(
  (SELECT rules_version FROM public.characters WHERE id = 'm4-char-soc-v1'),
  'soc-v1',
  'create_character_relational stamps soc-v1'
);
SELECT is(
  (SELECT rules_version FROM public.user_powers WHERE id = 'm4-power-soc-v1'),
  'soc-v1',
  'authenticated spoofed user_powers insert is overwritten to soc-v1'
);
SELECT is(
  (SELECT rules_version FROM public.encounters WHERE id = 'm4-enc-soc-v1'),
  'soc-v1',
  'authenticated spoofed encounters insert is overwritten to soc-v1'
);
SELECT is(
  (SELECT rules_version FROM public.crafting_sessions WHERE id = 'a1000000-0000-4000-8000-000000000001'::uuid),
  'soc-v1',
  'authenticated spoofed crafting_sessions insert is overwritten to soc-v1'
);

SELECT is(
  (SELECT public.get_character_relational_document('m4-char-soc-v1') ->> 'rulesVersion'),
  'soc-v1',
  'get_character_relational_document emits rulesVersion'
);

-- Release soc-v2 inside this transaction.
INSERT INTO public.rules_releases (version, status, parent_version, notes, released_at)
VALUES ('soc-v2', 'released', 'soc-v1', 'pgTAP fixture release', now() + interval '1 second');

SELECT is(
  public.active_rules_version(),
  'soc-v2',
  'active_rules_version returns soc-v2 after release'
);

-- Immutability as authenticated
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE
      v_patch jsonb;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config(
        'request.jwt.claims',
        '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}',
        true
      );
      SET LOCAL ROLE authenticated;
      UPDATE public.user_powers
        SET name = 'Edited power', rules_version = 'soc-v2'
        WHERE id = 'm4-power-soc-v1';
      UPDATE public.user_powers
        SET rules_version = 'bogus-v99'
        WHERE id = 'm4-power-soc-v1';
      v_patch := public.patch_character_relational(
        'm4-char-soc-v1',
        jsonb_build_object('name', 'M4 Hero edited', 'rulesVersion', 'soc-v2', 'rules_version', 'bogus-v99'),
        NULL
      );
      IF v_patch ->> 'status' IS DISTINCT FROM 'updated' THEN
        RAISE EXCEPTION 'patch_character_relational status %', v_patch;
      END IF;
    END;
    $do$;
  $q$,
  'authenticated UPDATE/PATCH cannot change rules_version after soc-v2'
);
RESET ROLE;

SELECT lives_ok(
  $q$
    SELECT public.provision_character_relational(
      'm4-char-soc-v1',
      '21000000-0000-4000-8000-000000000001',
      jsonb_build_object('name', 'M4 Hero provisioned', 'level', 1, 'rulesVersion', 'soc-v2')
    );
  $q$,
  'provision_character_relational existing-row upsert succeeds'
);

SELECT is(
  (SELECT rules_version FROM public.user_powers WHERE id = 'm4-power-soc-v1'),
  'soc-v1',
  'user_powers rules_version stays soc-v1 after spoofed UPDATE'
);
SELECT is(
  (SELECT rules_version FROM public.characters WHERE id = 'm4-char-soc-v1'),
  'soc-v1',
  'character rules_version stays soc-v1 after patch and provision upsert'
);
SELECT is(
  (SELECT public.get_character_relational_document('m4-char-soc-v1') ->> 'rulesVersion'),
  'soc-v1',
  'get_character_relational_document still returns soc-v1 after patch round-trip'
);

-- New inserts after soc-v2: authenticated and service_role
SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config(
        'request.jwt.claims',
        '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}',
        true
      );
      SET LOCAL ROLE authenticated;
      INSERT INTO public.user_powers (id, user_id, name, rules_version)
      VALUES (
        'm4-power-soc-v2',
        '21000000-0000-4000-8000-000000000001',
        'New power',
        'bogus-v99'
      );
    END;
    $do$;
  $q$,
  'authenticated INSERT after soc-v2 release'
);
RESET ROLE;

SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current()) ON CONFLICT DO NOTHING;
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      INSERT INTO public.official_powers (id, name, rules_version)
      VALUES ('m4-official-soc-v2', 'Official spoof', 'bogus-v99');
    END;
    $do$;
  $q$,
  'service_role INSERT after soc-v2 release'
);
RESET ROLE;

SELECT is(
  (SELECT rules_version FROM public.user_powers WHERE id = 'm4-power-soc-v2'),
  'soc-v2',
  'authenticated INSERT after soc-v2 stamps soc-v2'
);
SELECT is(
  (SELECT rules_version FROM public.official_powers WHERE id = 'm4-official-soc-v2'),
  'soc-v2',
  'service_role INSERT after soc-v2 stamps soc-v2'
);

SELECT * FROM finish();
ROLLBACK;
