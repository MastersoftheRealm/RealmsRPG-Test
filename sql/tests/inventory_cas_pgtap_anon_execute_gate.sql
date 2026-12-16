-- Assert live ACLs: anon must not EXECUTE unlisted public non-trigger functions (Supabase defaults).
BEGIN;

CREATE TEMP TABLE pgtap_anon_execute_allowlist (
  regprocedure text PRIMARY KEY,
  grant_source text NOT NULL,
  why text NOT NULL
) ON COMMIT DROP;

INSERT INTO pgtap_anon_execute_allowlist (regprocedure, grant_source, why) VALUES
  (
    'public.get_character_relational_document(text)',
    'supabase/migrations/20261216000100_grants.sql',
    'Pending Kadin product decision: intentional anon read RPC today; INVOKER + characters RLS'
  ),
  (
    'public._official_power_rebuilt_mechanic_part_names(boolean,text,integer,text,text,jsonb,jsonb)',
    'supabase/migrations/20261216000100_grants.sql',
    'Catalog parity: anon EXECUTE retained from production'
  ),
  (
    'public.map_feat_tag_phase1(text)',
    'supabase/migrations/20261216000100_grants.sql',
    'Catalog parity: anon EXECUTE retained from production'
  ),
  (
    'public.map_feat_tag_phase2(text)',
    'supabase/migrations/20261216000100_grants.sql',
    'Catalog parity: anon EXECUTE retained from production'
  ),
  (
    'public.map_feat_tag_phase3(text)',
    'supabase/migrations/20261216000100_grants.sql',
    'Catalog parity: anon EXECUTE retained from production'
  ),
  (
    'public.normalize_feat_tags(text)',
    'supabase/migrations/20261216000100_grants.sql',
    'Catalog parity: anon EXECUTE retained from production'
  );

SELECT plan(2 * (SELECT count(*)::int FROM pgtap_anon_execute_allowlist) + 1);

SELECT ok(
  to_regprocedure(a.regprocedure) IS NOT NULL,
  format('allowlist entry exists: %s', a.regprocedure)
)
FROM pgtap_anon_execute_allowlist a;

SELECT ok(
  has_function_privilege('anon', to_regprocedure(a.regprocedure), 'EXECUTE'),
  format('allowlist entry is anon-executable: %s', a.regprocedure)
)
FROM pgtap_anon_execute_allowlist a;

SELECT is(
  (
    SELECT coalesce(
      array_agg(p.oid::regprocedure::text ORDER BY p.oid::regprocedure::text),
      ARRAY[]::text[]
    )
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype <> 'pg_catalog.trigger'::regtype
      AND p.prokind IN ('f', 'p')
      AND NOT EXISTS (
        SELECT 1
        FROM pg_depend dep
        WHERE dep.classid = 'pg_proc'::regclass
          AND dep.objid = p.oid
          AND dep.deptype = 'e'
      )
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
      AND NOT EXISTS (
        SELECT 1
        FROM pgtap_anon_execute_allowlist a
        WHERE p.oid = to_regprocedure(a.regprocedure)
      )
  ),
  ARRAY[]::text[],
  'no unlisted public non-trigger functions are EXECUTE-able by anon'
);

SELECT * FROM finish();
ROLLBACK;