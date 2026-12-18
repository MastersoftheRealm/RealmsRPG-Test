-- M4 publish guard: numeric rule changes blocked until accept-or-defer (local stack only).
-- Must fail when 20261220000000_m4_publish_guard_numeric_rules.sql is reverted.
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;

SELECT plan(63);

-- ---------------------------------------------------------------------------
-- Helpers exist and stay closed
-- ---------------------------------------------------------------------------
SELECT is(public.accept_or_defer_ready(), false, 'accept_or_defer_ready is false');

SELECT is(
  public.rules_number_tokens('Base speed 30'),
  ARRAY['30']::text[],
  'rules_number_tokens extracts a digit run'
);
SELECT is(
  public.rules_number_tokens('1.0 vs 1'),
  ARRAY['1', '1']::text[],
  '1.0 normalizes to 1'
);
SELECT is(
  public.rules_number_tokens('1D4 and D20'),
  ARRAY['1d4', 'd20']::text[],
  'dice tokens are lowercased'
);
SELECT is(
  public.rules_number_tokens('range 30–60 cm'),
  ARRAY['30', '60']::text[],
  'en dash between digits is a range separator, not a unary minus'
);
SELECT is(
  public.rules_number_tokens('mod -2 and (-3)'),
  ARRAY['-2', '-3']::text[],
  'unary minus is kept at start of a number after whitespace or ('
);
SELECT is(
  public.rules_number_tokens('half ½ and 1/4'),
  ARRAY['1/2', '1/4']::text[],
  'vulgar fractions stay fractions'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.enforce_rules_publish_guard()', 'EXECUTE'),
  'anon cannot EXECUTE enforce_rules_publish_guard'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.enforce_rules_publish_guard()', 'EXECUTE'),
  'authenticated cannot EXECUTE enforce_rules_publish_guard'
);
SELECT ok(
  NOT has_function_privilege('service_role', 'public.enforce_rules_publish_guard()', 'EXECUTE'),
  'service_role cannot EXECUTE enforce_rules_publish_guard'
);
SELECT ok(
  NOT has_table_privilege('service_role', 'private.rules_guard_bypass', 'INSERT'),
  'service_role has no INSERT on private.rules_guard_bypass'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'private.rules_guard_bypass', 'INSERT'),
  'authenticated has no INSERT on private.rules_guard_bypass'
);

-- ---------------------------------------------------------------------------
-- Fixtures (owner bypass; live INSERT is locked in PR 2)
-- ---------------------------------------------------------------------------
INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current());
INSERT INTO public.core_rules (id, data, updated_at)
VALUES
  ('COMBAT', '{"baseSpeed":30,"note":"walk"}'::jsonb, now()),
  ('CONDITIONS', '{"blinded":{"name":"Blinded","description":"Cannot see."}}'::jsonb, now());

INSERT INTO public.codex_parts (id, name, description, base_tp, sources)
VALUES ('901', 'Guard Part', 'A sturdy plate.', 4, ARRAY['Core']);

INSERT INTO public.codex_feats (id, name, description, skill_req, sources)
VALUES ('902', 'Guard Feat', 'Needs a skill.', '10', ARRAY['Core']);

INSERT INTO public.codex_skills (id, name, description, base_skill, sources)
VALUES ('10', 'Athletics', 'Climb.', 'athletics-base', ARRAY['Core']),
       ('11', 'Stealth', 'Hide.', NULL, ARRAY['Core']);

INSERT INTO public.official_enhanced_items (
  id, name, currency_cost, rarity, base_item_source, base_item_id, base_item_name,
  power_source, power_id, power_name, uses_type, payload
) VALUES (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'Guard Item',
  10,
  'common',
  'codex',
  'a1b2c3e4-1111-4111-8111-aaaaaaaaaaaa',
  'Base Sword',
  'official',
  'a1b2c3e4-2222-4222-8222-bbbbbbbbbbbb',
  'Guard Bolt',
  'permanent',
  '{}'::jsonb
);

INSERT INTO public.official_powers (id, name, description, payload, created_at, updated_at)
VALUES (
  'guard-power-1',
  'Guard Bolt',
  'A bolt of force.',
  '{"parts":[{"id":"901","op_1_en":2}],"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}'::jsonb,
  now(),
  now()
);

INSERT INTO public.codex_archetypes (id, name, type, sources)
VALUES ('guard-arch-1', 'Guard Path', 'martial', ARRAY['Core']);

INSERT INTO public.codex_archetype_levels (archetype_id, level, feats, notes)
VALUES ('guard-arch-1', 2, '902', 'Gain 1 feat');
DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();

SELECT throws_ok(
  $q$
    INSERT INTO public.codex_parts (id, name, description, base_tp, sources)
    VALUES ('903', 'New Part', 'Brand new.', 9, ARRAY['Core']);
  $q$,
  'PGR01',
  NULL,
  'INSERT of a new codex_parts row requires a release'
);
SELECT throws_ok(
  $q$
    INSERT INTO public.official_powers (id, name, description, payload)
    VALUES ('guard-power-new', 'New Power', 'Fresh.', '{"energy":12}'::jsonb);
  $q$,
  'PGR01',
  NULL,
  'INSERT of a new official_powers row requires a release'
);

-- ---------------------------------------------------------------------------
-- service_role numeric / ID / typo cases
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      UPDATE public.core_rules
        SET data = jsonb_set(data, '{baseSpeed}', '35')
        WHERE id = 'COMBAT';
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'service_role numeric UPDATE on core_rules COMBAT.baseSpeed is blocked'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      UPDATE public.codex_parts SET base_tp = 8 WHERE id = '901';
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'service_role numeric UPDATE on codex_parts.base_tp is blocked'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      UPDATE public.codex_feats SET skill_req = '11' WHERE id = '902';
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'service_role skill_req ID swap on codex_feats is blocked'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      UPDATE public.official_powers
        SET payload = '{"parts":[{"id":"903","op_1_en":2}],"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-02T00:00:00Z"}'::jsonb
        WHERE id = 'guard-power-1';
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'service_role official_powers payload.parts[].id swap is blocked'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      UPDATE public.core_rules
        SET data = '{"blinded":{"name":"Blinded","description":"Cannot see!"}}'::jsonb
        WHERE id = 'CONDITIONS';
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'core_rules condition description typo requires a release'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      UPDATE public.codex_parts SET description = 'A sturdy plate!' WHERE id = '901';
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'codex_parts description typo requires a release'
);
RESET ROLE;

INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current()) ON CONFLICT DO NOTHING;
INSERT INTO public.codex_parts (id, name, description, base_tp, sources)
VALUES
  ('904', 'Token Part', 'Costs 1.0 TP.', 1, ARRAY['Core']),
  ('905', 'Dice Part', 'Deal 1D4 damage.', 1, ARRAY['Core']);
DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();

SELECT throws_ok(
  $q$
    UPDATE public.codex_parts SET description = 'Costs 1 TP.' WHERE id = '904';
  $q$,
  'PGR01',
  NULL,
  '1.0 vs 1 in mechanical text requires a release'
);

SELECT throws_ok(
  $q$
    UPDATE public.codex_parts SET description = 'Deal 1d4 damage.' WHERE id = '905';
  $q$,
  'PGR01',
  NULL,
  'dice case change requires a release'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      UPDATE public.official_powers
        SET description = 'A bolt of force!',
            payload = '{"parts":[{"id":"901","op_1_en":2}],"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-12-20T00:00:00Z"}'::jsonb,
            updated_at = now()
        WHERE id = 'guard-power-1';
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'official description typo with refreshed payload.updatedAt requires a release'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    UPDATE public.official_powers
      SET payload = '{"parts":[{"id":"901","op_1_en":5}],"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-12-20T00:00:00Z"}'::jsonb
      WHERE id = 'guard-power-1';
  $q$,
  'PGR01',
  NULL,
  'official payload number change is blocked'
);

SELECT throws_ok(
  $q$
    UPDATE public.codex_parts SET id = '999' WHERE id = '901';
  $q$,
  'PGR01',
  NULL,
  'codex id PK change is blocked'
);

SELECT throws_ok(
  $q$
    DELETE FROM public.codex_parts WHERE id = '901';
  $q$,
  'PGR01',
  NULL,
  'DELETE of a codex row is blocked'
);

SELECT throws_ok(
  $q$
    DELETE FROM public.official_powers WHERE id = 'guard-power-1';
  $q$,
  'PGR01',
  NULL,
  'DELETE of an official row is blocked'
);

SELECT throws_ok(
  $q$
    TRUNCATE public.core_rules;
  $q$,
  'PGR01',
  NULL,
  'TRUNCATE of core_rules is blocked'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      UPDATE public.core_rules SET data = jsonb_set(data, '{baseSpeed}', '40') WHERE id = 'COMBAT';
    EXCEPTION WHEN SQLSTATE 'PGR01' THEN
      IF SQLERRM NOT LIKE 'RULES_RELEASE_REQUIRED:%' THEN
        RAISE EXCEPTION 'missing RULES_RELEASE_REQUIRED prefix: %', SQLERRM;
      END IF;
      RAISE;
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'guard error uses PGR01 and RULES_RELEASE_REQUIRED prefix'
);

-- ---------------------------------------------------------------------------
-- Archetype levels through replace_archetype_levels as service_role
-- Deferred checks are forced with SET CONSTRAINTS before assertions.
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      PERFORM public.replace_archetype_levels(
        'guard-arch-1',
        '[{"level":2,"feats":"902","notes":"Gain 1 feat"}]'::jsonb
      );
      SET CONSTRAINTS ALL IMMEDIATE;
      SET CONSTRAINTS ALL DEFERRED;
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'identical replace_archetype_levels requires a release'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      PERFORM public.replace_archetype_levels(
        'guard-arch-1',
        '[{"level":2,"feats":"902","notes":"Gain 1 feat"},{"level":3,"feats":"902","notes":"Gain 1 feat"}]'::jsonb
      );
      SET CONSTRAINTS ALL IMMEDIATE;
      SET CONSTRAINTS ALL DEFERRED;
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'replace_archetype_levels adding a level requires a release'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      PERFORM public.replace_archetype_levels(
        'guard-arch-1',
        '[{"level":2,"feats":"999","notes":"Gain 1 feat"},{"level":3,"feats":"902","notes":"Gain 1 feat"}]'::jsonb
      );
      SET CONSTRAINTS ALL IMMEDIATE;
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'replace_archetype_levels changing a feat list is blocked'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      PERFORM public.replace_archetype_levels(
        'guard-arch-1',
        '[{"level":2,"feats":"902","notes":"Gain 1 feat"}]'::jsonb
      );
      SET CONSTRAINTS ALL IMMEDIATE;
    END;
    $do$;
  $q$,
  'PGR01',
  NULL,
  'replace_archetype_levels removing a level is blocked'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DELETE FROM public.codex_archetype_levels WHERE archetype_id = 'guard-arch-1' AND level = 2;
    SET CONSTRAINTS ALL IMMEDIATE;
  $q$,
  'PGR01',
  NULL,
  'direct DELETE of an archetype level is blocked'
);

SELECT throws_ok(
  $q$
    UPDATE public.codex_archetype_levels SET feats = '11' WHERE archetype_id = 'guard-arch-1' AND level = 2;
    SET CONSTRAINTS ALL IMMEDIATE;
  $q$,
  'PGR01',
  NULL,
  'direct UPDATE of an archetype level list is blocked'
);

SELECT throws_ok(
  $q$
    DELETE FROM public.codex_archetypes WHERE id = 'guard-arch-1';
    SET CONSTRAINTS ALL IMMEDIATE;
  $q$,
  'PGR01',
  NULL,
  'archetype DELETE cascade is blocked'
);

-- ---------------------------------------------------------------------------
-- authenticated cannot bypass
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current());
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated cannot INSERT the bypass table'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current());
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'service_role cannot INSERT the bypass table'
);
RESET ROLE;

SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      SET LOCAL ROLE authenticated;
      UPDATE public.core_rules SET data = jsonb_set(data, '{baseSpeed}', '99') WHERE id = 'COMBAT';
    END;
    $do$;
  $q$,
  'authenticated direct UPDATE on core_rules does not raise (RLS filters the write)'
);
RESET ROLE;

SELECT is(
  (SELECT data ->> 'baseSpeed' FROM public.core_rules WHERE id = 'COMBAT'),
  '30',
  'authenticated direct write cannot bypass the guard or change core_rules'
);

-- ---------------------------------------------------------------------------
-- rules_releases (section E)
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $q$
    INSERT INTO public.rules_releases (version, status, accept_or_defer_enabled, numeric_diff_count, notes)
    VALUES ('soc-guard-aod', 'draft', true, 0, 'should fail');
  $q$,
  'PGR01',
  NULL,
  'INSERT cannot set accept_or_defer_enabled true'
);

SELECT throws_ok(
  $q$
    INSERT INTO public.rules_releases (version, status, numeric_diff_count, notes, released_at)
    VALUES ('soc-guard-num', 'released', 2, 'numeric release', now());
  $q$,
  'PGR01',
  NULL,
  'released row with numeric_diff_count > 0 is blocked'
);

SELECT lives_ok(
  $q$
    INSERT INTO public.rules_releases (version, status, numeric_diff_count, notes, released_at)
    VALUES ('soc-guard-ok', 'released', 0, 'typo release', now());
  $q$,
  'released row with numeric_diff_count 0 is allowed'
);

SELECT throws_ok(
  $q$
    UPDATE public.rules_releases SET notes = 'changed' WHERE version = 'soc-v1';
  $q$,
  'PGR01',
  NULL,
  'released row is immutable except withdraw'
);

SELECT lives_ok(
  $q$
    UPDATE public.rules_releases SET status = 'withdrawn' WHERE version = 'soc-guard-ok';
  $q$,
  'released row may move to withdrawn'
);

SELECT throws_ok(
  $q$
    DELETE FROM public.rules_releases WHERE version = 'soc-v1';
  $q$,
  'PGR01',
  NULL,
  'DELETE of a released row is refused'
);

-- ---------------------------------------------------------------------------
-- Owner bypass (section F + Critic: keep row through deferred commit check)
-- ---------------------------------------------------------------------------
SELECT lives_ok(
  $q$
    INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current());
    UPDATE public.core_rules SET data = jsonb_set(data, '{baseSpeed}', '31') WHERE id = 'COMBAT';
  $q$,
  'owner bypass allows a numeric change inside its transaction'
);

SELECT is(
  (SELECT data ->> 'baseSpeed' FROM public.core_rules WHERE id = 'COMBAT'),
  '31',
  'owner bypass numeric change landed'
);

SELECT lives_ok(
  $q$
    INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current())
      ON CONFLICT (txid) DO NOTHING;
    UPDATE public.codex_archetype_levels
      SET feats = '903'
      WHERE archetype_id = 'guard-arch-1' AND level = 2;
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
  $q$,
  'owner bypass allows an archetype-level change through the deferred check'
);

SELECT lives_ok(
  $q$
    INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current())
      ON CONFLICT (txid) DO NOTHING;
    UPDATE public.rules_releases SET notes = 'owner edit' WHERE version = 'soc-v1';
  $q$,
  'owner bypass applies to rules_releases'
);

-- The outer pgTAP transaction still holds the bypass row. Simulate the next
-- transaction by removing it; a later write must be guarded again.
DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();

SELECT throws_ok(
  $q$
    UPDATE public.core_rules SET data = jsonb_set(data, '{baseSpeed}', '32') WHERE id = 'COMBAT';
  $q$,
  'PGR01',
  NULL,
  'the next write after the bypass row is gone is guarded again'
);

-- ---------------------------------------------------------------------------
-- Exact-match reference columns (Critic: digit-preserving ID / source / base_skill)
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $q$
    UPDATE public.official_enhanced_items
      SET power_id = 'f1e2a3b4-2222-4222-8222-bbbbbbbbbbbb',
          base_item_id = 'f1e2a3b4-1111-4111-8111-aaaaaaaaaaaa'
      WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  $q$,
  'PGR01',
  NULL,
  'digit-preserving power_id and base_item_id swap is blocked'
);

SELECT throws_ok(
  $q$
    UPDATE public.official_enhanced_items
      SET power_source = 'custom',
          base_item_source = 'custom'
      WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  $q$,
  'PGR01',
  NULL,
  'flipping power_source and base_item_source is blocked'
);

SELECT throws_ok(
  $q$
    UPDATE public.codex_skills SET base_skill = 'acrobatics-base' WHERE id = '10';
  $q$,
  'PGR01',
  NULL,
  'changing codex_skills.base_skill is blocked'
);

CREATE OR REPLACE FUNCTION public.accept_or_defer_ready() RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY INVOKER
    SET search_path = ''
    AS $$
  SELECT true;
$$;

SELECT throws_ok(
  $q$
    UPDATE public.official_enhanced_items
      SET power_id = 'f1e2a3b4-2222-4222-8222-bbbbbbbbbbbb',
          base_item_id = 'f1e2a3b4-1111-4111-8111-aaaaaaaaaaaa'
      WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  $q$,
  'PGR01',
  NULL,
  'digit-preserving power_id swap still requires a release when accept-or-defer is ready'
);

SELECT throws_ok(
  $q$
    UPDATE public.official_enhanced_items
      SET power_source = 'custom',
          base_item_source = 'custom'
      WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  $q$,
  'PGR01',
  NULL,
  'flipping power_source still requires a release when accept-or-defer is ready'
);

SELECT throws_ok(
  $q$
    UPDATE public.codex_skills SET base_skill = 'acrobatics-base' WHERE id = '10';
  $q$,
  'PGR01',
  NULL,
  'changing codex_skills.base_skill still requires a release when accept-or-defer is ready'
);

CREATE OR REPLACE FUNCTION public.accept_or_defer_ready() RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY INVOKER
    SET search_path = ''
    AS $$
  SELECT false;
$$;

-- Typo edits publish through the release workspace, not a direct live UPDATE.
SELECT is(
  public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'typo release'),
  'soc-v2',
  'typo release draft is soc-v2'
);
SELECT lives_ok(
  $q$
    SELECT public.rules_release_save_change(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v2',
      'codex_parts',
      '901',
      'update',
      (SELECT to_jsonb(p) || '{"description":"A sturdy plate!"}'::jsonb FROM public.codex_parts p WHERE id = '901'),
      NULL
    );
  $q$,
  'typo edit saves onto the draft'
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v2', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v2', 'approve', NULL);
SELECT lives_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v2'
    );
  $q$,
  'typo release publishes through rules_release_publish'
);
SELECT is(
  (SELECT description FROM public.codex_parts WHERE id = '901'),
  'A sturdy plate!',
  'published typo is live'
);

SELECT is(
  (SELECT count(*)::int FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND NOT t.tgisinternal
      AND t.tgname LIKE 'rules_publish_guard%'),
  34,
  '34 publish-guard triggers on the 16 tables, truncate set, and rules_releases'
);

SELECT is(
  (SELECT count(*)::int FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND NOT t.tgisinternal
      AND c.relname = 'codex_archetype_levels'
      AND t.tgname IN ('track_archetype_level_guard', 'check_archetype_level_guard')),
  2,
  'two archetype-level guard triggers exist'
);

SELECT * FROM finish();
ROLLBACK;
