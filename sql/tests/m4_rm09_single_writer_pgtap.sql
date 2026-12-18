-- M4 RM-09 PR 2: single-writer lock (local stack only).
-- Must fail when 20261222000000_m4_rm09_single_writer_lock.sql is reverted.
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;

SELECT plan(20);

INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current());
INSERT INTO public.codex_parts (id, name, description, base_tp, sources)
VALUES ('901', 'Lock Part', 'A sturdy plate.', 4, ARRAY['Core']);
INSERT INTO public.codex_species (
  id, name, description, type, sources, image_id, image_url, catalog_listing, source
) VALUES (
  'sp-lock', 'Lock Species', 'A test species.', 'humanoid', ARRAY['Core'],
  NULL, NULL, 'listed', 'Core'
);
INSERT INTO public.codex_archetypes (id, name, type, sources)
VALUES ('arch-lock', 'Lock Path', 'martial', ARRAY['Core']);
INSERT INTO public.codex_archetype_levels (archetype_id, level, feats, notes)
VALUES ('arch-lock', 2, '901', 'Gain 1 feat');
DELETE FROM private.rules_guard_bypass WHERE txid = txid_current();

SELECT throws_ok(
  $q$
    INSERT INTO public.codex_parts (id, name, description, base_tp, sources)
    VALUES ('902', 'New Part', 'Brand new.', 1, ARRAY['Core']);
  $q$,
  'PGR01',
  NULL,
  'direct content INSERT is refused'
);

SELECT throws_ok(
  $q$
    UPDATE public.codex_parts SET description = 'Changed.' WHERE id = '901';
  $q$,
  'PGR01',
  NULL,
  'direct content UPDATE is refused'
);

SELECT throws_ok(
  $q$
    DELETE FROM public.codex_parts WHERE id = '901';
  $q$,
  'PGR01',
  NULL,
  'direct content DELETE is refused'
);

SELECT throws_ok(
  $q$
    INSERT INTO public.codex_archetype_levels (archetype_id, level, feats, notes)
    VALUES ('arch-lock', 3, '901', 'Gain 1 more');
  $q$,
  'PGR01',
  NULL,
  'direct archetype level INSERT is refused'
);

SELECT throws_ok(
  $q$
    UPDATE public.codex_archetype_levels SET notes = 'Changed' WHERE archetype_id = 'arch-lock' AND level = 2;
  $q$,
  'PGR01',
  NULL,
  'direct archetype level UPDATE is refused'
);

SELECT throws_ok(
  $q$
    DELETE FROM public.codex_archetype_levels WHERE archetype_id = 'arch-lock' AND level = 2;
  $q$,
  'PGR01',
  NULL,
  'direct archetype level DELETE is refused'
);

SELECT lives_ok(
  $q$
    UPDATE public.codex_species
      SET image_id = NULL,
          image_url = 'https://example.test/lock.png',
          catalog_listing = 'unlisted',
          source = 'Playtest',
          sources = ARRAY['Playtest'],
          updated_at = now()
      WHERE id = 'sp-lock';
  $q$,
  'metadata-only UPDATE of image, listing, and sources is allowed'
);

SELECT is(
  (SELECT catalog_listing FROM public.codex_species WHERE id = 'sp-lock'),
  'unlisted',
  'metadata listing edit landed'
);

SELECT is(
  public.rules_release_create('21000000-0000-4000-8000-000000000003'::uuid, 'lock typo'),
  'soc-v2',
  'single-writer draft is soc-v2'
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

SELECT throws_ok(
  $q$
    SELECT public.rules_release_withdraw(
      '21000000-0000-4000-8000-000000000003'::uuid,
      'soc-v1'
    );
  $q$,
  'PGR02',
  NULL,
  'withdrawing baseline soc-v1 is refused'
);

SELECT public.rules_release_withdraw('21000000-0000-4000-8000-000000000003'::uuid, 'soc-v2');

SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private' AND p.proname = 'rules_release_col_list'
  ),
  'private.rules_release_col_list is dropped'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private' AND p.proname = 'rules_release_insert_cols'
  ),
  'private.rules_release_insert_cols is dropped'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private' AND p.proname = 'rules_release_content_cols'
  ),
  'private.rules_release_content_cols is dropped'
);

SELECT ok(
  (SELECT prosecdef FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'enforce_rules_publish_guard'),
  'enforce_rules_publish_guard stays SECURITY DEFINER'
);

SELECT ok(
  pg_get_functiondef('public.enforce_rules_publish_guard()'::regprocedure)
    LIKE '%RULES_RELEASE_REQUIRED:%',
  'publish guard raises RULES_RELEASE_REQUIRED'
);

SELECT ok(
  pg_get_functiondef('public.check_archetype_level_guard()'::regprocedure)
    LIKE '%RULES_RELEASE_REQUIRED:%',
  'archetype level guard raises RULES_RELEASE_REQUIRED'
);

SELECT is(
  (SELECT count(*)::int FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND NOT t.tgisinternal
      AND t.tgname LIKE 'rules_publish_guard%'
      AND t.tgname <> 'rules_publish_guard_rules_releases'
      AND pg_get_triggerdef(t.oid) LIKE '%INSERT%'),
  16,
  '16 row publish-guard triggers cover INSERT'
);

SELECT * FROM finish();
ROLLBACK;
