-- In-scope counts from the Dec 15 catalog. Run after supabase db reset.
-- Platform objects (storage iceberg tables, supabase_functions default ACLs,
-- event triggers other than ensure_rls) are not asserted here.
BEGIN;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;
SELECT plan(17);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'),
  59,
  '59 public tables'
);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity),
  59,
  'RLS enabled on all 59 public tables'
);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity),
  0,
  'no public table forces RLS'
);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'private') AND c.relkind IN ('v', 'm')),
  0,
  '0 views in public or private'
);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'S'),
  1,
  'one public sequence'
);

SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'private')),
  90,
  '90 functions'
);

SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'),
  60,
  '60 public functions'
);

SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private'),
  30,
  '30 private functions'
);

SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND EXISTS (
        SELECT 1 FROM aclexplode(p.proacl) a
        WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
      )),
  13,
  '13 public functions keep PUBLIC EXECUTE'
);

SELECT is(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public'),
  128,
  '128 public policies'
);

SELECT is(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'),
  8,
  '8 storage.objects policies'
);

SELECT is(
  (SELECT count(*)::int FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND NOT t.tgisinternal),
  94,
  '94 public non-internal triggers'
);

SELECT ok(
  EXISTS (
    SELECT 1 FROM pg_event_trigger
    WHERE evtname = 'ensure_rls'
      AND evtevent = 'ddl_command_end'
      AND evtfoid = 'public.rls_auto_enable()'::regprocedure
  ),
  'ensure_rls calls public.rls_auto_enable()'
);

SELECT is(
  (SELECT count(*)::int
    FROM pg_default_acl d
    JOIN pg_namespace n ON n.oid = d.defaclnamespace,
      aclexplode(d.defaclacl) a
    WHERE pg_get_userbyid(d.defaclrole) = 'postgres'
      AND n.nspname IN ('public', 'private')),
  48,
  '48 postgres default ACL grants in public and private'
);

SELECT is((SELECT count(*)::int FROM storage.buckets), 4, '4 buckets');

SELECT is(
  (SELECT count(*)::int FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public'),
  5,
  'supabase_realtime publishes 5 public tables'
);

SELECT ok(
  NOT has_table_privilege('anon', 'public.characters', 'TRUNCATE'),
  'anon has no TRUNCATE on characters'
);

SELECT * FROM finish();
ROLLBACK;
