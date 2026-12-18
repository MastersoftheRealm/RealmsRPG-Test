-- M4 plain domain tables: rules_releases + action_receipts (local stack only).
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;

SELECT plan(27);

SELECT is(
  (SELECT count(*)::int FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'),
  59,
  '59 public tables including rules_releases and action_receipts'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = 'work'
  ),
  'polymorphic work table does not exist'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = 'work_revision'
  ),
  'polymorphic work_revision table does not exist'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = 'personal_head'
  ),
  'polymorphic personal_head table does not exist'
);

SELECT is(
  (SELECT count(*)::int FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('rules_releases', 'action_receipts')
      AND udt_name = 'jsonb'),
  0,
  'zero JSONB columns on rules_releases and action_receipts'
);

SELECT is(
  (SELECT status FROM public.rules_releases WHERE version = 'soc-v1'),
  'released',
  'soc-v1 seeded as released'
);

SELECT ok(
  (SELECT released_at IS NOT NULL FROM public.rules_releases WHERE version = 'soc-v1'),
  'soc-v1 released_at is not null'
);

SELECT throws_ok(
  $q$
    INSERT INTO public.rules_releases (version, status, accept_or_defer_enabled, numeric_diff_count)
    VALUES ('soc-v1-test-bad', 'released', false, 0);
  $q$,
  '23514',
  NULL,
  'rules_releases_released_at_required rejects released without released_at'
);

DO $seed$
BEGIN
  INSERT INTO public.rules_releases (version, status, accept_or_defer_enabled, numeric_diff_count, notes)
  VALUES ('soc-draft-pgtap', 'draft', false, 0, 'pgTAP fixture draft row')
  ON CONFLICT (version) DO UPDATE SET status = EXCLUDED.status, notes = EXCLUDED.notes;
END;
$seed$;

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'anon', true);
      SET LOCAL ROLE anon;
      SELECT count(*) INTO c FROM public.rules_releases WHERE version = 'soc-v1';
      IF c <> 1 THEN RAISE EXCEPTION 'expected 1 row, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon can SELECT released rules_releases (soc-v1)'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'anon', true);
      SET LOCAL ROLE anon;
      SELECT count(*) INTO c FROM public.rules_releases WHERE version = 'soc-draft-pgtap';
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon cannot see draft rules_releases'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'anon', true);
      SET LOCAL ROLE anon;
      PERFORM 1 FROM public.action_receipts LIMIT 1;
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'anon has no SELECT grant on action_receipts'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'anon', true);
      SET LOCAL ROLE anon;
      INSERT INTO public.rules_releases (version, status, notes, released_at)
      VALUES ('anon-insert', 'released', 'x', now());
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'anon cannot INSERT rules_releases'
);

SELECT ok(
  NOT has_table_privilege('anon', 'public.action_receipts', 'INSERT'),
  'anon lacks INSERT on action_receipts'
);

SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO public.action_receipts (user_id, action_kind, idempotency_key, target_id)
      VALUES (
        '21000000-0000-4000-8000-000000000001'::uuid,
        'pgtap.test',
        'key-owner',
        'target-a'
      );
    END;
    $do$;
  $q$,
  'authenticated can INSERT own action_receipt'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO public.action_receipts (user_id, action_kind, idempotency_key)
      VALUES (
        '21000000-0000-4000-8000-000000000002'::uuid,
        'pgtap.test',
        'key-other'
      );
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated cannot INSERT action_receipt for another user'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM public.action_receipts
        WHERE user_id = '21000000-0000-4000-8000-000000000001'::uuid
          AND idempotency_key = 'key-owner';
      IF c <> 1 THEN RAISE EXCEPTION 'expected 1 row, got %', c; END IF;
    END;
    $do$;
  $q$,
  'authenticated can SELECT own action_receipts'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM public.action_receipts
        WHERE user_id = '21000000-0000-4000-8000-000000000002'::uuid;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows, got %', c; END IF;
    END;
    $do$;
  $q$,
  'authenticated cannot SELECT another users action_receipts'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.action_receipts', 'UPDATE'),
  'authenticated lacks UPDATE on action_receipts'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.action_receipts', 'DELETE'),
  'authenticated lacks DELETE on action_receipts'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      SET LOCAL ROLE authenticated;
      UPDATE public.action_receipts SET action_kind = 'mutated' WHERE idempotency_key = 'key-owner';
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated cannot UPDATE action_receipts'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM public.action_receipts WHERE idempotency_key = 'key-owner';
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated cannot DELETE action_receipts'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO public.rules_releases (version, status, released_at)
      VALUES ('auth-insert', 'released', now());
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated cannot INSERT rules_releases'
);

SELECT ok(
  NOT has_table_privilege('service_role', 'public.rules_releases', 'INSERT'),
  'service_role has no INSERT on rules_releases'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      SET LOCAL ROLE service_role;
      SELECT count(*) INTO c FROM public.rules_releases WHERE version = 'soc-draft-pgtap';
      IF c <> 1 THEN RAISE EXCEPTION 'expected 1 draft row, got %', c; END IF;
    END;
    $do$;
  $q$,
  'service_role bypasses RLS and reads draft rules_releases'
);

SELECT ok(
  has_table_privilege('authenticated', 'public.rules_releases', 'SELECT'),
  'authenticated has SELECT on rules_releases'
);

SELECT ok(
  has_table_privilege('anon', 'public.rules_releases', 'SELECT'),
  'anon has SELECT on rules_releases'
);

SELECT ok(
  has_table_privilege('authenticated', 'public.action_receipts', 'INSERT'),
  'authenticated has INSERT on action_receipts'
);

SELECT * FROM finish();
ROLLBACK;