-- M4 RM-09 PR 1: rules release workspace database layer (local stack only).
-- Must fail when 20261221000000_m4_rm09_rules_release_workspace.sql is reverted.
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;

SELECT plan(86);

CREATE FUNCTION pg_temp.after_release() RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  SET CONSTRAINTS ALL IMMEDIATE;
  SET CONSTRAINTS ALL DEFERRED;
  DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();
  DELETE FROM private.rules_release_apply WHERE txid = txid_current();
END;
$$;

-- ---------------------------------------------------------------------------
-- Helpers / grants
-- ---------------------------------------------------------------------------
SELECT ok(
  NOT has_function_privilege('anon', 'public.rules_release_create(uuid,text)', 'EXECUTE'),
  'anon cannot EXECUTE rules_release_create'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.rules_release_create(uuid,text)', 'EXECUTE'),
  'authenticated cannot EXECUTE rules_release_create'
);
SELECT ok(
  has_function_privilege('service_role', 'public.rules_release_create(uuid,text)', 'EXECUTE'),
  'service_role can EXECUTE rules_release_create'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.rules_release_workspace(uuid,text)', 'EXECUTE'),
  'anon cannot EXECUTE rules_release_workspace'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.rules_release_workspace(uuid,text)', 'EXECUTE'),
  'authenticated cannot EXECUTE rules_release_workspace'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.rules_release_publish(uuid,text)', 'EXECUTE'),
  'anon cannot EXECUTE rules_release_publish'
);
SELECT ok(
  NOT has_table_privilege('service_role', 'private.rules_release_changes', 'SELECT'),
  'service_role cannot read private.rules_release_changes'
);
SELECT ok(
  NOT has_table_privilege('service_role', 'private.rules_release_events', 'SELECT'),
  'service_role cannot read private.rules_release_events'
);
SELECT ok(
  NOT has_table_privilege('service_role', 'private.rules_release_apply', 'SELECT'),
  'service_role cannot read private.rules_release_apply'
);
SELECT ok(
  NOT has_table_privilege('service_role', 'public.rules_releases', 'INSERT'),
  'service_role cannot INSERT rules_releases'
);
SELECT ok(
  NOT has_table_privilege('service_role', 'public.rules_releases', 'UPDATE'),
  'service_role cannot UPDATE rules_releases'
);

SELECT throws_ok(
  $q$
    SELECT public.rules_release_create('21000000-0000-4000-8000-000000000001'::uuid, 'nope');
  $q$,
  'PGR02',
  NULL,
  'non-admin cannot create a release'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      SET LOCAL ROLE service_role;
      UPDATE public.rules_releases SET notes = 'hack' WHERE version = 'soc-v1';
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'service_role direct UPDATE of rules_releases is refused'
);
RESET ROLE;

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      SET LOCAL ROLE authenticated;
      INSERT INTO public.rules_releases (version, status, notes)
      VALUES ('auth-draft', 'draft', 'x');
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated direct INSERT of rules_releases is refused'
);
RESET ROLE;

SELECT lives_ok(
  $q$
    INSERT INTO public.rules_releases (version, status, notes)
    VALUES ('soc-owner-draft', 'draft', 'owner insert');
  $q$,
  'owner direct INSERT of a draft still works'
);
DELETE FROM public.rules_releases WHERE version = 'soc-owner-draft';

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current());
INSERT INTO public.codex_parts (id, name, description, base_tp, sources)
VALUES ('901', 'Release Part', 'A sturdy plate.', 4, ARRAY['Core']);

INSERT INTO public.codex_species (
  id, name, description, type, sources, image_id, image_url, catalog_listing, source
) VALUES (
  'sp-1', 'Release Species', 'A test species.', 'humanoid', ARRAY['Core'],
  NULL, NULL, 'listed', 'Core'
);

INSERT INTO public.codex_archetypes (id, name, type, sources)
VALUES ('arch-1', 'Release Path', 'martial', ARRAY['Core']);

INSERT INTO public.codex_archetype_levels (archetype_id, level, feats, notes)
VALUES ('arch-1', 2, '901', 'Gain 1 feat'),
       ('arch-1', 3, '901', 'Gain 1 more');

INSERT INTO public.realms_images (id, name, storage_path, public_url)
VALUES (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'Release Art',
  'qa/release.png',
  'https://example.test/release.png'
);
DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();

-- ---------------------------------------------------------------------------
-- Create / naming / parent_version / drafts invisible
-- ---------------------------------------------------------------------------
SELECT is(
  public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'first draft'),
  'soc-v2',
  'create assigns soc-v2 after soc-v1'
);

SELECT is(
  (SELECT parent_version FROM public.rules_releases WHERE version = 'soc-v2'),
  'soc-v1',
  'create sets parent_version to active_rules_version()'
);

SELECT throws_ok(
  $q$
    SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'second');
  $q$,
  'PGR02',
  NULL,
  'second open draft is refused'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      SET LOCAL ROLE anon;
      SELECT count(*) INTO c FROM public.rules_releases WHERE version = 'soc-v2';
      IF c <> 0 THEN RAISE EXCEPTION 'draft visible to anon'; END IF;
    END;
    $do$;
  $q$,
  'drafts are invisible to players'
);
RESET ROLE;

-- workflow RPC succeeds via apply marker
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
  'admin save_change writes a prep update'
);

SELECT throws_ok(
  $q$
    SELECT public.rules_release_save_change(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v2',
      'codex_parts',
      '901',
      'update',
      (SELECT to_jsonb(p) FROM public.codex_parts p WHERE id = '901'),
      NULL
    );
  $q$,
  'PGR02',
  NULL,
  'revision conflict when expected revision is missing'
);

SELECT throws_ok(
  $q$
    SELECT public.rules_release_save_change(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v2',
      'codex_parts',
      '902',
      'insert',
      '{"id":"902","name":"Partial"}'::jsonb,
      NULL
    );
  $q$,
  'PGR02',
  NULL,
  'partial proposed row is rejected'
);

SELECT throws_ok(
  $q$
    SELECT public.rules_release_save_change(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v2',
      'codex_parts',
      '902',
      'insert',
      (SELECT to_jsonb(p) || '{"id":"902","nmae":"x"}'::jsonb FROM public.codex_parts p WHERE id = '901'),
      NULL
    );
  $q$,
  'PGR02',
  NULL,
  'unknown proposed key is rejected'
);

SELECT throws_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v2'
    );
  $q$,
  'PGR02',
  NULL,
  'release without approval is refused'
);

SELECT is(
  public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v2', 'submit', NULL),
  'submit',
  'submit moves preparing to submitted'
);
SELECT is(
  public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v2', 'approve', NULL),
  'approve',
  'approve moves submitted to approved'
);

SELECT is(
  public.rules_release_save_change(
    '21000000-0000-4000-8000-000000000003'::uuid,
    'soc-v2',
    'codex_parts',
    '901',
    'update',
    (SELECT to_jsonb(p) || '{"description":"A sturdy plate!!"}'::jsonb FROM public.codex_parts p WHERE id = '901'),
    1
  ),
  2,
  'edit after approval increments revision'
);
SELECT is(
  (SELECT review_state FROM public.rules_releases WHERE version = 'soc-v2'),
  'preparing',
  'edit after approval resets review_state to preparing'
);

SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v2', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v2', 'approve', NULL);

-- caller numeric_diff_count is overwritten
UPDATE public.rules_releases SET numeric_diff_count = 99 WHERE version = 'soc-v2';

SELECT lives_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v2'
    );
  $q$,
  'text-only release publishes'
);
SELECT pg_temp.after_release();
SELECT is(
  (SELECT description FROM public.codex_parts WHERE id = '901'),
  'A sturdy plate!!',
  'text-only release applies the prepared description'
);
SELECT is(
  (SELECT numeric_diff_count FROM public.rules_releases WHERE version = 'soc-v2'),
  0,
  'caller numeric_diff_count is overwritten with the computed count'
);
SELECT is(public.active_rules_version(), 'soc-v2', 'published version becomes active');

SELECT lives_ok(
  $q$
    SELECT public.rules_release_withdraw(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v2'
    );
  $q$,
  'withdraw of the latest released version succeeds'
);
SELECT pg_temp.after_release();
SELECT is(
  (SELECT description FROM public.codex_parts WHERE id = '901'),
  'A sturdy plate.',
  'withdraw restores live content'
);

-- version names skip withdrawn
SELECT is(
  public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'after withdraw'),
  'soc-v3',
  'create skips withdrawn version names'
);

-- numeric release refused and nothing applied
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v3',
  'codex_parts',
  '901',
  'update',
  (SELECT to_jsonb(p) || '{"base_tp":9}'::jsonb FROM public.codex_parts p WHERE id = '901'),
  NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v3', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v3', 'approve', NULL);

SELECT throws_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v3'
    );
  $q$,
  'PGR01',
  NULL,
  'numeric release is refused while the guard is closed'
);
SELECT is(
  (SELECT base_tp FROM public.codex_parts WHERE id = '901'),
  4::numeric,
  'numeric release applies nothing'
);
SELECT is(
  (SELECT status FROM public.rules_releases WHERE version = 'soc-v3'),
  'draft',
  'numeric release leaves the draft unpublished'
);

SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v3', 'return', NULL);
SELECT public.rules_release_drop_change(
  '21000000-0000-4000-8000-000000000003'::uuid, 'soc-v3', 'codex_parts', '901', 1
);

-- new-entry-only release publishes with count 0
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v3',
  'codex_parts',
  '902',
  'insert',
  (SELECT (to_jsonb(p) - 'updated_at') || jsonb_build_object(
      'id', '902', 'name', 'New Part', 'description', 'Brand new.', 'base_tp', 9,
      'updated_at', to_jsonb(p) -> 'updated_at'
    ) FROM public.codex_parts p WHERE id = '901'),
  NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v3', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v3', 'approve', NULL);
SELECT lives_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v3'
    );
  $q$,
  'new-entry-only release publishes'
);
SELECT pg_temp.after_release();
SELECT is(
  (SELECT numeric_diff_count FROM public.rules_releases WHERE version = 'soc-v3'),
  0,
  'new-entry-only release stores numeric_diff_count 0'
);
SELECT is(
  (SELECT name FROM public.codex_parts WHERE id = '902'),
  'New Part',
  'new-entry-only release inserts the live row'
);

SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v3');
SELECT pg_temp.after_release();
SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.codex_parts WHERE id = '902'),
  'withdraw of an insert removes the live row'
);
SELECT ok(
  EXISTS (SELECT 1 FROM public.codex_retired_ids WHERE entity_type = 'codex_parts' AND id = '902'),
  'withdraw of an insert writes a tombstone'
);

SELECT is(
  public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'delete draft'),
  'soc-v4',
  'create continues version numbering'
);

SELECT throws_ok(
  $q$
    SELECT public.rules_release_save_change(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v4',
      'codex_parts',
      '902',
      'insert',
      (SELECT (to_jsonb(p) - 'id') || '{"id":"902"}'::jsonb FROM public.codex_parts p WHERE id = '901'),
      NULL
    );
  $q$,
  'PGR02',
  NULL,
  'insert of a retired id is refused'
);

-- delete release refused while guard closed
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v4', 'codex_parts', '901', 'delete', NULL, NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v4', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v4', 'approve', NULL);
SELECT throws_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v4'
    );
  $q$,
  'PGR01',
  NULL,
  'delete release is refused while the guard is closed'
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v4', 'return', NULL);
SELECT public.rules_release_drop_change(
  '21000000-0000-4000-8000-000000000003'::uuid, 'soc-v4', 'codex_parts', '901', 1
);

-- stale base vs direct-edit columns
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v4',
  'codex_species',
  'sp-1',
  'update',
  (SELECT to_jsonb(s) || '{"description":"A test species!"}'::jsonb FROM public.codex_species s WHERE id = 'sp-1'),
  NULL
);
UPDATE public.codex_species
  SET image_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      image_url = 'https://example.test/release.png',
      catalog_listing = 'unlisted',
      source = 'Playtest',
      sources = ARRAY['Playtest']
  WHERE id = 'sp-1';
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v4', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v4', 'approve', NULL);
SELECT lives_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v4'
    );
  $q$,
  'direct-edit column drift does not cause stale base'
);
SELECT pg_temp.after_release();
SELECT is(
  (SELECT description FROM public.codex_species WHERE id = 'sp-1'),
  'A test species!',
  'release applies the content edit'
);
SELECT is(
  (SELECT source FROM public.codex_species WHERE id = 'sp-1'),
  'Playtest',
  'direct source edit survives release'
);
SELECT is(
  (SELECT catalog_listing FROM public.codex_species WHERE id = 'sp-1'),
  'unlisted',
  'direct catalog_listing edit survives release'
);

SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v4');
SELECT pg_temp.after_release();
SELECT is(
  (SELECT source FROM public.codex_species WHERE id = 'sp-1'),
  'Playtest',
  'direct source edit survives withdraw'
);

-- deleted image + release/withdraw
SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'image');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v5',
  'codex_species',
  'sp-1',
  'update',
  (SELECT to_jsonb(s) || '{"description":"A test species!!"}'::jsonb FROM public.codex_species s WHERE id = 'sp-1'),
  NULL
);
DELETE FROM public.realms_images WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v5', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v5', 'approve', NULL);
SELECT lives_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v5'
    );
  $q$,
  'release succeeds after the realms_images row is deleted'
);
SELECT pg_temp.after_release();
SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v5');
SELECT pg_temp.after_release();

-- stale base on content
SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'stale');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v6',
  'codex_parts',
  '901',
  'update',
  (SELECT to_jsonb(p) || '{"description":"Prep text"}'::jsonb FROM public.codex_parts p WHERE id = '901'),
  NULL
);
INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current()) ON CONFLICT DO NOTHING;
UPDATE public.codex_parts SET description = 'Live drift' WHERE id = '901';
DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v6', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v6', 'approve', NULL);
SELECT throws_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v6'
    );
  $q$,
  'PGR02',
  NULL,
  'stale content base is refused'
);
INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current()) ON CONFLICT DO NOTHING;
UPDATE public.codex_parts SET description = 'A sturdy plate.' WHERE id = '901';
DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v6', 'return', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v6', 'discard', 'drop it');
SELECT ok(
  (SELECT discarded_at IS NOT NULL FROM public.rules_releases WHERE version = 'soc-v6'),
  'discard sets discarded_at'
);
SELECT is(
  (SELECT count(*)::int FROM private.rules_release_changes WHERE release_version = 'soc-v6'),
  0,
  'discard deletes staged changes'
);
SELECT ok(
  EXISTS (
    SELECT 1 FROM private.rules_release_events
    WHERE release_version = 'soc-v6' AND event = 'discarded'
      AND (detail ->> 'count')::int = 1
  ),
  'discard logs dropped change count'
);

-- discarded names are not reused
SELECT is(
  public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'after discard'),
  'soc-v7',
  'create skips discarded version names'
);

-- concurrent / stale parent
INSERT INTO public.rules_releases (version, status, parent_version, notes, released_at)
VALUES ('concurrent-rel', 'released', 'soc-v1', 'concurrent fixture', now() + interval '1 second');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v7',
  'codex_parts',
  '901',
  'update',
  (SELECT to_jsonb(p) || '{"description":"Parent stale"}'::jsonb FROM public.codex_parts p WHERE id = '901'),
  NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v7', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v7', 'approve', NULL);
SELECT throws_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v7'
    );
  $q$,
  'PGR02',
  NULL,
  'concurrent release causes stale parent version on publish'
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v7', 'return', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v7', 'discard', NULL);
INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current()) ON CONFLICT DO NOTHING;
UPDATE public.rules_releases SET status = 'withdrawn' WHERE version = 'concurrent-rel';
DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();

-- sources array round-trip + official enhanced uuid insert + promoted column
INSERT INTO public.realms_images (id, name, storage_path, public_url)
VALUES (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'Release Art',
  'qa/release.png',
  'https://example.test/release.png'
);
DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();
SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'apply spec');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v8',
  'codex_parts',
  '903',
  'insert',
  (SELECT to_jsonb(p) || jsonb_build_object(
      'id', '903', 'name', 'Array Part', 'description', 'Has sources.',
      'sources', '["Core","Playtest"]'::jsonb
    ) FROM public.codex_parts p WHERE id = '901'),
  NULL
);
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v8',
  'official_enhanced_items',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'insert',
  jsonb_build_object(
    'id', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'name', 'Release Item',
    'description', 'Uuid insert',
    'currency_cost', 10,
    'rarity', 'common',
    'base_item_source', 'codex',
    'base_item_id', 'a1b2c3e4-1111-4111-8111-aaaaaaaaaaaa',
    'base_item_name', 'Base Sword',
    'base_item_description', NULL,
    'power_source', 'official',
    'power_id', 'a1b2c3e4-2222-4222-8222-bbbbbbbbbbbb',
    'power_name', 'Bolt',
    'uses_type', 'permanent',
    'uses_count', NULL,
    'payload', '{}'::jsonb,
    'created_at', now(),
    'updated_at', now(),
    'catalog_listing', 'listed',
    'rules_version', 'soc-v1'
  ),
  NULL
);
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v8',
  'official_powers',
  'pow-1',
  'insert',
  jsonb_build_object(
    'id', 'pow-1',
    'name', 'Release Bolt',
    'description', 'A bolt.',
    'action_type', 'action',
    'is_reaction', false,
    'innate', false,
    'created_at', now(),
    'updated_at', now(),
    'payload', '{"range_steps":3}'::jsonb,
    'range_steps', 7,
    'duration_type', NULL,
    'duration_value', NULL,
    'area_type', NULL,
    'area_level', NULL,
    'damage', '[]'::jsonb,
    'image_id', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'image_url', 'https://example.test/release.png',
    'catalog_listing', 'listed',
    'rules_version', 'soc-v1'
  ),
  NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v8', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v8', 'approve', NULL);
SELECT lives_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v8'
    );
  $q$,
  'apply-spec inserts publish'
);
SELECT pg_temp.after_release();
SELECT is(
  (SELECT sources FROM public.codex_parts WHERE id = '903'),
  ARRAY['Core', 'Playtest']::text[],
  'array column sources round-trips through release'
);
SELECT is(
  (SELECT name FROM public.official_enhanced_items WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  'Release Item',
  'official_enhanced_items uuid insert via release'
);
SELECT is(
  (SELECT range_steps FROM public.official_powers WHERE id = 'pow-1'),
  7,
  'promoted column explicit value is preserved'
);
SELECT is(
  (SELECT image_id FROM public.official_powers WHERE id = 'pow-1'),
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
  'uuid image_id round-trips through release'
);
SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v8');
SELECT pg_temp.after_release();

-- archetype levels
SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'levels');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v9',
  'codex_archetype_levels',
  'arch-1:4',
  'insert',
  jsonb_build_object(
    'id', 0, 'archetype_id', 'arch-1', 'level', 4,
    'feats', '901', 'skills', NULL, 'powers', NULL, 'techniques', NULL,
    'armaments', NULL, 'equipment', NULL, 'remove_feats', NULL,
    'remove_powers', NULL, 'remove_techniques', NULL, 'remove_armaments', NULL,
    'notes', 'Gain a feat', 'created_at', now(), 'updated_at', now()
  ),
  NULL
);
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v9',
  'codex_archetype_levels',
  'arch-1:2',
  'update',
  (SELECT to_jsonb(l) || '{"notes":"Gain 1 feat!"}'::jsonb
     FROM public.codex_archetype_levels l WHERE archetype_id = 'arch-1' AND level = 2),
  NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v9', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v9', 'approve', NULL);
SELECT lives_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v9'
    );
  $q$,
  'add and modify archetype levels publishes'
);
SELECT pg_temp.after_release();
SELECT is(
  (SELECT count(*)::int FROM public.codex_archetype_levels WHERE archetype_id = 'arch-1'),
  3,
  'added level is live'
);
SELECT is(
  (SELECT notes FROM public.codex_archetype_levels WHERE archetype_id = 'arch-1' AND level = 2),
  'Gain 1 feat!',
  'modified level notes are live'
);
SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v9');
SELECT pg_temp.after_release();
SELECT is(
  (SELECT count(*)::int FROM public.codex_archetype_levels WHERE archetype_id = 'arch-1'),
  2,
  'withdraw restores the original level set'
);
SELECT is(
  (SELECT notes FROM public.codex_archetype_levels WHERE archetype_id = 'arch-1' AND level = 2),
  'Gain 1 feat',
  'withdraw restores modified level notes'
);

-- add archetype with levels, then withdraw
SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'new arch');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v10',
  'codex_archetypes',
  'arch-2',
  'insert',
  (SELECT to_jsonb(a) || '{"id":"arch-2","name":"New Path"}'::jsonb FROM public.codex_archetypes a WHERE id = 'arch-1'),
  NULL
);
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v10',
  'codex_archetype_levels',
  'arch-2:2',
  'insert',
  jsonb_build_object(
    'id', 0, 'archetype_id', 'arch-2', 'level', 2,
    'feats', '901', 'skills', NULL, 'powers', NULL, 'techniques', NULL,
    'armaments', NULL, 'equipment', NULL, 'remove_feats', NULL,
    'remove_powers', NULL, 'remove_techniques', NULL, 'remove_armaments', NULL,
    'notes', 'New path feat', 'created_at', now(), 'updated_at', now()
  ),
  NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v10', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v10', 'approve', NULL);
SELECT public.rules_release_publish('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v10');
SELECT pg_temp.after_release();
SELECT ok(EXISTS (SELECT 1 FROM public.codex_archetypes WHERE id = 'arch-2'), 'new archetype is live');
SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v10');
SELECT pg_temp.after_release();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.codex_archetypes WHERE id = 'arch-2'), 'withdraw removes the new archetype');

-- delete archetype with levels + withdraw restores parent and cascade-deleted levels
-- Guard is closed, so a delete release is refused. Open the guard for this restore proof.
CREATE OR REPLACE FUNCTION public.accept_or_defer_ready() RETURNS boolean
    LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT true; $$;

SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'delete arch');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v11', 'codex_archetypes', 'arch-1', 'delete', NULL, NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v11', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v11', 'approve', NULL);
SELECT lives_ok(
  $q$
    SELECT public.rules_release_publish(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v11'
    );
  $q$,
  'delete archetype publishes when accept-or-defer is ready'
);
SELECT pg_temp.after_release();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.codex_archetypes WHERE id = 'arch-1'), 'deleted archetype is gone');
SELECT ok(
  EXISTS (
    SELECT 1 FROM private.rules_release_changes
    WHERE release_version = 'soc-v11'
      AND table_name = 'codex_archetype_levels'
      AND op = 'delete'
      AND before_row IS NOT NULL
  ),
  'cascade-deleted levels are recorded before parent delete'
);
SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v11');
SELECT pg_temp.after_release();
SELECT ok(EXISTS (SELECT 1 FROM public.codex_archetypes WHERE id = 'arch-1'), 'withdraw restores deleted archetype parent');
SELECT is(
  (SELECT count(*)::int FROM public.codex_archetype_levels WHERE archetype_id = 'arch-1'),
  2,
  'withdraw restores cascade-deleted levels'
);

CREATE OR REPLACE FUNCTION public.accept_or_defer_ready() RETURNS boolean
    LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT false; $$;

-- remove one level / remove all levels while guard open
CREATE OR REPLACE FUNCTION public.accept_or_defer_ready() RETURNS boolean
    LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT true; $$;
SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'drop level');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v12', 'codex_archetype_levels', 'arch-1:3', 'delete', NULL, NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v12', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v12', 'approve', NULL);
SELECT public.rules_release_publish('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v12');
SELECT pg_temp.after_release();
SELECT is(
  (SELECT count(*)::int FROM public.codex_archetype_levels WHERE archetype_id = 'arch-1'),
  1,
  'removing one level leaves the other'
);
SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v12');
SELECT pg_temp.after_release();

SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'drop all');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v13', 'codex_archetype_levels', 'arch-1:2', 'delete', NULL, NULL
);
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v13', 'codex_archetype_levels', 'arch-1:3', 'delete', NULL, NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v13', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v13', 'approve', NULL);
SELECT public.rules_release_publish('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v13');
SELECT pg_temp.after_release();
SELECT is(
  (SELECT count(*)::int FROM public.codex_archetype_levels WHERE archetype_id = 'arch-1'),
  0,
  'removing all levels leaves an empty set'
);
SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v13');
SELECT pg_temp.after_release();
SELECT is(
  (SELECT count(*)::int FROM public.codex_archetype_levels WHERE archetype_id = 'arch-1'),
  2,
  'withdraw restores all removed levels without sequence id collision'
);
CREATE OR REPLACE FUNCTION public.accept_or_defer_ready() RETURNS boolean
    LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT false; $$;

-- tombstone on delete + withdraw, using open guard
CREATE OR REPLACE FUNCTION public.accept_or_defer_ready() RETURNS boolean
    LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT true; $$;
SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'tombstone');
SELECT public.rules_release_save_change(
  '21000000-0000-4000-8000-000000000003'::uuid,
  'soc-v14', 'codex_parts', '901', 'delete', NULL, NULL
);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v14', 'submit', NULL);
SELECT public.rules_release_transition('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v14', 'approve', NULL);
SELECT public.rules_release_publish('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v14');
SELECT pg_temp.after_release();
SELECT ok(
  EXISTS (SELECT 1 FROM public.codex_retired_ids WHERE entity_type = 'codex_parts' AND id = '901'),
  'release delete writes a tombstone'
);
SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v14');
SELECT pg_temp.after_release();
SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.codex_retired_ids WHERE entity_type = 'codex_parts' AND id = '901'),
  'withdraw of a delete removes the tombstone'
);
SELECT ok(EXISTS (SELECT 1 FROM public.codex_parts WHERE id = '901'), 'withdraw of a delete restores the row');
CREATE OR REPLACE FUNCTION public.accept_or_defer_ready() RETURNS boolean
    LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT false; $$;

-- workspace read RPC
SELECT public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'workspace');
SELECT ok(
  (public.rules_release_workspace('21000000-0000-4000-8000-000000000003'::uuid, NULL) ->> 'open_draft_version') = 'soc-v15',
  'workspace returns the open draft'
);
SELECT ok(
  jsonb_typeof(public.rules_release_workspace('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v15') -> 'releases') = 'array',
  'workspace returns releases'
);
SELECT throws_ok(
  $q$
    SELECT public.rules_release_workspace('21000000-0000-4000-8000-000000000001'::uuid, NULL);
  $q$,
  'PGR02',
  NULL,
  'non-admin cannot read the workspace'
);

SELECT ok(
  (public.rules_release_admin_rows('21000000-0000-4000-8000-000000000003'::uuid, 'codex_parts') ->> 'draft_version') = 'soc-v15',
  'admin_rows returns the open draft version'
);

SELECT throws_ok(
  $q$
    UPDATE private.rules_release_events SET event = 'created' WHERE release_version = 'soc-v15';
  $q$,
  'PGR02',
  NULL,
  'rules_release_events rejects UPDATE'
);

SELECT * FROM finish();
ROLLBACK;
