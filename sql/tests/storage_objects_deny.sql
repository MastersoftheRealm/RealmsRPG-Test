-- storage.objects RLS deny/allow matrix (local stack only). One transaction; rolls back all seeds and policy mutation.
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;

SELECT plan(64);

-- R1: bypass storage delete-protection trigger when present so DELETE cells measure RLS, not the trigger.
DO $delete_bypass$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'storage'
      AND c.relname = 'objects'
      AND t.tgname = 'protect_objects_delete'
      AND NOT t.tgisinternal
  ) THEN
    PERFORM set_config('storage.allow_delete_query', 'true', true);
  END IF;
END;
$delete_bypass$;

SELECT ok(
  true,
  (SELECT CASE
    WHEN EXISTS (
      SELECT 1
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'storage'
        AND c.relname = 'objects'
        AND t.tgname = 'protect_objects_delete'
        AND NOT t.tgisinternal
    )
    THEN 'R1: protect_objects_delete present; storage.allow_delete_query bypass set in transaction'
    ELSE 'R1: protect_objects_delete absent on this stack; DELETE cells are RLS-only'
  END)
);

SELECT ok(
  (SELECT c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'storage' AND c.relname = 'objects'),
  'RLS enabled on storage.objects'
);

SELECT is(
  (SELECT b.public FROM storage.buckets b WHERE b.id = 'codex-art'),
  true,
  'codex-art bucket is public'
);
SELECT is(
  (SELECT b.file_size_limit FROM storage.buckets b WHERE b.id = 'codex-art'),
  5242880::bigint,
  'codex-art file_size_limit'
);
SELECT is(
  (SELECT b.public FROM storage.buckets b WHERE b.id = 'portraits'),
  true,
  'portraits bucket is public'
);
SELECT is(
  (SELECT b.file_size_limit FROM storage.buckets b WHERE b.id = 'portraits'),
  5242880::bigint,
  'portraits file_size_limit'
);
SELECT is(
  (SELECT b.public FROM storage.buckets b WHERE b.id = 'profile-pictures'),
  true,
  'profile-pictures bucket is public'
);
SELECT is(
  (SELECT b.file_size_limit FROM storage.buckets b WHERE b.id = 'profile-pictures'),
  5242880::bigint,
  'profile-pictures file_size_limit'
);
SELECT is(
  (SELECT b.public FROM storage.buckets b WHERE b.id = 'vtt-maps'),
  false,
  'vtt-maps bucket is private'
);
SELECT is(
  (SELECT b.file_size_limit FROM storage.buckets b WHERE b.id = 'vtt-maps'),
  26214400::bigint,
  'vtt-maps file_size_limit'
);

-- Seed objects (postgres session; bypasses RLS).
INSERT INTO storage.objects (id, bucket_id, name, version) VALUES
  (gen_random_uuid(), 'portraits', '00000000-0000-4000-8000-0000000000a1/seed.png', '1'),
  (gen_random_uuid(), 'portraits', '00000000-0000-4000-8000-0000000000a1/delete-me.png', '1'),
  (gen_random_uuid(), 'profile-pictures', '00000000-0000-4000-8000-0000000000a1.png', '1'),
  (gen_random_uuid(), 'profile-pictures', '00000000-0000-4000-8000-0000000000a1.delete.png', '1'),
  (gen_random_uuid(), 'codex-art', 'library/00000000-0000-0000-0000-000000000001.png', '1'),
  (gen_random_uuid(), 'vtt-maps', 'campaign1/scene1/object.png', '1');

-- Profile fixture: service_role for user_profiles + role_policies (R2 upsert).
DO $profile_fixture$
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  SET LOCAL ROLE service_role;
  INSERT INTO public.user_profiles (id, role, created_at, updated_at)
  VALUES ('00000000-0000-4000-8000-0000000000a1', 'playtester', now(), now())
  ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

  INSERT INTO public.role_policies (
    role,
    max_campaigns,
    max_players_per_campaign,
    max_characters,
    max_custom_powers,
    max_custom_techniques,
    max_custom_armaments,
    max_custom_creatures,
    permissions
  ) VALUES (
    'playtester',
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    jsonb_build_object('can_upload_profile_picture', true)
  )
  ON CONFLICT (role) DO UPDATE SET
    permissions = EXCLUDED.permissions;
END;
$profile_fixture$;

-- portraits: anon DDDD
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      SELECT count(*) INTO c FROM storage.objects
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon portraits select deny (0 rows)'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'portraits', '00000000-0000-4000-8000-0000000000a1/anon-insert.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'anon portraits insert deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      UPDATE storage.objects SET metadata = '{"t":1}'::jsonb
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows updated, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon portraits update deny (0 rows)'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      DELETE FROM storage.objects
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows deleted, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon portraits delete deny (0 rows)'
);

-- portraits: non-owner DDDD
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner portraits select deny'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'portraits', '00000000-0000-4000-8000-0000000000a1/other-insert.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'non-owner portraits insert deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE storage.objects SET metadata = '{"t":1}'::jsonb
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows updated, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner portraits update deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM storage.objects
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows deleted, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner portraits delete deny'
);

-- portraits: owner AAAA
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      IF c <> 1 THEN RAISE EXCEPTION 'expected 1 row, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner portraits select allow'
);

SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'portraits', '00000000-0000-4000-8000-0000000000a1/owner-insert.png', '1');
    END;
    $do$;
  $q$,
  'owner portraits insert allow'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE storage.objects SET metadata = '{"owner":true}'::jsonb
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 1 THEN RAISE EXCEPTION 'expected 1 row updated, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner portraits update allow'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM storage.objects
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/delete-me.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 1 THEN RAISE EXCEPTION 'expected 1 row deleted, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner portraits delete allow (RLS with delete bypass)'
);

-- profile-pictures: anon DDDD (same pattern)
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      SELECT count(*) INTO c FROM storage.objects
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon profile-pictures select deny'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'profile-pictures', '00000000-0000-4000-8000-0000000000a1.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'anon profile-pictures insert deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      UPDATE storage.objects SET metadata = '{"t":1}'::jsonb
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows updated, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon profile-pictures update deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      DELETE FROM storage.objects
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows deleted, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon profile-pictures delete deny'
);

-- profile-pictures: non-owner DDDD
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner profile-pictures select deny'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'profile-pictures', '00000000-0000-4000-8000-0000000000a1.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'non-owner profile-pictures insert deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE storage.objects SET metadata = '{"t":1}'::jsonb
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows updated, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner profile-pictures update deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM storage.objects
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows deleted, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner profile-pictures delete deny'
);

-- profile-pictures: owner allow with can_upload_profile_picture true
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      IF c <> 1 THEN RAISE EXCEPTION 'expected 1 row, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner profile-pictures select allow (flag on)'
);

SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'profile-pictures', '00000000-0000-4000-8000-0000000000a1.insert.png', '1');
    END;
    $do$;
  $q$,
  'owner profile-pictures insert allow (flag on)'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE storage.objects SET metadata = '{"owner":true}'::jsonb
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 1 THEN RAISE EXCEPTION 'expected 1 row updated, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner profile-pictures update allow (flag on)'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM storage.objects
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.delete.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 1 THEN RAISE EXCEPTION 'expected 1 row deleted, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner profile-pictures delete allow (flag on)'
);

-- profile-pictures: owner with can_upload_profile_picture false (R2)
DO $flag_off$
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  SET LOCAL ROLE service_role;
  UPDATE public.role_policies
  SET permissions = permissions || jsonb_build_object('can_upload_profile_picture', false)
  WHERE role = 'playtester';
END;
$flag_off$;

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      IF c <> 1 THEN RAISE EXCEPTION 'expected select still allowed, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner profile-pictures select allow (flag off)'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'profile-pictures', '00000000-0000-4000-8000-0000000000a1.flag-off.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'owner profile-pictures insert deny (flag off)'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE storage.objects SET metadata = '{"x":1}'::jsonb
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows updated, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner profile-pictures update deny (flag off)'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM storage.objects
        WHERE bucket_id = 'profile-pictures' AND name = '00000000-0000-4000-8000-0000000000a1.png';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'expected 0 rows deleted, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner profile-pictures delete deny (flag off)'
);

-- codex-art: all actors D (12 cells)
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      SELECT count(*) INTO c FROM storage.objects WHERE bucket_id = 'codex-art';
      IF c <> 0 THEN RAISE EXCEPTION 'anon codex-art select expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon codex-art select deny'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'codex-art', 'library/x.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'anon codex-art insert deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      UPDATE storage.objects SET metadata = '{}'::jsonb WHERE bucket_id = 'codex-art';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'anon codex-art update expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon codex-art update deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      DELETE FROM storage.objects WHERE bucket_id = 'codex-art';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'anon codex-art delete expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon codex-art delete deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects WHERE bucket_id = 'codex-art';
      IF c <> 0 THEN RAISE EXCEPTION 'non-owner codex-art select expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner codex-art select deny'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'codex-art', 'library/y.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'non-owner codex-art insert deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE storage.objects SET metadata = '{}'::jsonb WHERE bucket_id = 'codex-art';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'non-owner codex-art update expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner codex-art update deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM storage.objects WHERE bucket_id = 'codex-art';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'non-owner codex-art delete expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner codex-art delete deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects WHERE bucket_id = 'codex-art';
      IF c <> 0 THEN RAISE EXCEPTION 'owner-path codex-art select expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner uid codex-art select deny (no policy)'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'codex-art', 'library/z.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'owner uid codex-art insert deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE storage.objects SET metadata = '{}'::jsonb WHERE bucket_id = 'codex-art';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'owner uid codex-art update expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner uid codex-art update deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM storage.objects WHERE bucket_id = 'codex-art';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'owner uid codex-art delete expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner uid codex-art delete deny'
);

-- vtt-maps: all 12 deny
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      SELECT count(*) INTO c FROM storage.objects WHERE bucket_id = 'vtt-maps';
      IF c <> 0 THEN RAISE EXCEPTION 'anon vtt-maps select expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon vtt-maps select deny'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'vtt-maps', 'c/s/x.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'anon vtt-maps insert deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      UPDATE storage.objects SET metadata = '{}'::jsonb WHERE bucket_id = 'vtt-maps';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'anon vtt-maps update expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon vtt-maps update deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      DELETE FROM storage.objects WHERE bucket_id = 'vtt-maps';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'anon vtt-maps delete expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'anon vtt-maps delete deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects WHERE bucket_id = 'vtt-maps';
      IF c <> 0 THEN RAISE EXCEPTION 'non-owner vtt-maps select expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner vtt-maps select deny'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'vtt-maps', 'c/s/y.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'non-owner vtt-maps insert deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE storage.objects SET metadata = '{}'::jsonb WHERE bucket_id = 'vtt-maps';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'non-owner vtt-maps update expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner vtt-maps update deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM storage.objects WHERE bucket_id = 'vtt-maps';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'non-owner vtt-maps delete expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'non-owner vtt-maps delete deny'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects WHERE bucket_id = 'vtt-maps';
      IF c <> 0 THEN RAISE EXCEPTION 'owner uid vtt-maps select expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner uid vtt-maps select deny'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO storage.objects (id, bucket_id, name, version)
      VALUES (gen_random_uuid(), 'vtt-maps', 'c/s/z.png', '1');
    END;
    $do$;
  $q$,
  '42501', NULL, 'owner uid vtt-maps insert deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE storage.objects SET metadata = '{}'::jsonb WHERE bucket_id = 'vtt-maps';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'owner uid vtt-maps update expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner uid vtt-maps update deny'
);
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM storage.objects WHERE bucket_id = 'vtt-maps';
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c <> 0 THEN RAISE EXCEPTION 'owner uid vtt-maps delete expected 0, got %', c; END IF;
    END;
    $do$;
  $q$,
  'owner uid vtt-maps delete deny'
);

-- Standing mutation deny then bucket-wide portraits read (rolls back with transaction).
SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      IF c <> 0 THEN RAISE EXCEPTION 'standing deny: expected 0 rows, got %', c; END IF;
    END;
    $do$;
  $q$,
  'mutation standing: non-owner portraits select deny'
);

RESET ROLE;

ALTER POLICY "Users can read own portraits" ON storage.objects
  USING (bucket_id = 'portraits');

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      SELECT count(*) INTO c FROM storage.objects
        WHERE bucket_id = 'portraits' AND name = '00000000-0000-4000-8000-0000000000a1/seed.png';
      IF c <> 1 THEN RAISE EXCEPTION 'loosened policy: expected 1 row, got %', c; END IF;
    END;
    $do$;
  $q$,
  'mutation loosened: non-owner portraits select returns owner row'
);

SELECT * FROM finish();
ROLLBACK;