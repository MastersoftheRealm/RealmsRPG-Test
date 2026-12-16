-- Counts from the Dec 15 catalog export. Run after supabase db reset.
-- On master, reset creates none of these public objects, so the counts fail.
BEGIN;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;
SELECT plan(21);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'),
  57,
  '57 public tables'
);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity),
  57,
  'RLS enabled on all 57 public tables'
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
    WHERE n.nspname = 'storage' AND c.relkind IN ('r', 'p')),
  10,
  '10 storage tables'
);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')),
  68,
  '68 relations'
);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'private', 'storage') AND c.relkind IN ('v', 'm')),
  0,
  '0 views'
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
  49,
  '49 functions'
);

SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'),
  43,
  '43 public functions'
);

SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private'),
  6,
  '6 private functions'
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
  (SELECT count(*)::int FROM pg_policies WHERE schemaname IN ('public', 'storage')),
  132,
  '132 policies'
);

SELECT is(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public'),
  124,
  '124 public policies'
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
    WHERE n.nspname IN ('public', 'storage') AND NOT t.tgisinternal),
  53,
  '53 non-internal triggers'
);

SELECT is((SELECT count(*)::int FROM pg_event_trigger), 7, '7 event triggers');

SELECT ok(
  EXISTS (
    SELECT 1 FROM pg_event_trigger
    WHERE evtname = 'ensure_rls'
      AND evtevent = 'ddl_command_end'
      AND evtfoid = 'public.rls_auto_enable()'::regprocedure
  ),
  'ensure_rls calls public.rls_auto_enable()'
);

SELECT is((SELECT count(*)::int FROM pg_default_acl), 24, '24 default ACL rows');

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
