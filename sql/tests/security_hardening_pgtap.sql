-- DB security hardening pgTAP. Local stack only.
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;

SELECT plan(31);

-- Critic requirement #1: privilege bits, not only auth.uid() failures.
SELECT ok(
  NOT has_function_privilege('anon', 'public.insert_user_library_row_with_quota(text,jsonb)', 'EXECUTE'),
  'anon cannot EXECUTE insert_user_library_row_with_quota'
);
SELECT ok(
  NOT has_function_privilege('service_role', 'public.insert_user_library_row_with_quota(text,jsonb)', 'EXECUTE'),
  'service_role cannot EXECUTE insert_user_library_row_with_quota'
);
SELECT ok(
  has_function_privilege('authenticated', 'public.insert_user_library_row_with_quota(text,jsonb)', 'EXECUTE'),
  'authenticated can EXECUTE insert_user_library_row_with_quota'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.insert_table_row_from_jsonb_keys(regclass,jsonb)', 'EXECUTE'),
  'anon cannot EXECUTE insert_table_row_from_jsonb_keys'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.insert_table_row_from_jsonb_keys(regclass,jsonb)', 'EXECUTE'),
  'authenticated cannot EXECUTE insert_table_row_from_jsonb_keys'
);
SELECT ok(
  NOT has_function_privilege('service_role', 'public.insert_table_row_from_jsonb_keys(regclass,jsonb)', 'EXECUTE'),
  'service_role cannot EXECUTE insert_table_row_from_jsonb_keys'
);
SELECT ok(
  has_function_privilege('postgres', 'public.insert_table_row_from_jsonb_keys(regclass,jsonb)', 'EXECUTE'),
  'postgres can EXECUTE insert_table_row_from_jsonb_keys'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      PERFORM 1 FROM public.codex_retired_ids LIMIT 1;
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'anon SELECT on codex_retired_ids is denied'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      INSERT INTO public.codex_retired_ids (entity_type, id) VALUES ('feat', 'anon-deny');
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'anon INSERT on codex_retired_ids is denied'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      UPDATE public.codex_retired_ids SET retired_by = 'anon' WHERE false;
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'anon UPDATE on codex_retired_ids is denied'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      DELETE FROM public.codex_retired_ids WHERE false;
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'anon DELETE on codex_retired_ids is denied'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      PERFORM 1 FROM public.codex_retired_ids LIMIT 1;
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated SELECT on codex_retired_ids is denied'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      INSERT INTO public.codex_retired_ids (entity_type, id) VALUES ('feat', 'auth-deny');
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated INSERT on codex_retired_ids is denied'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      UPDATE public.codex_retired_ids SET retired_by = 'auth' WHERE false;
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated UPDATE on codex_retired_ids is denied'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      DELETE FROM public.codex_retired_ids WHERE false;
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated DELETE on codex_retired_ids is denied'
);

SELECT lives_ok(
  $q$
    DO $do$
    DECLARE c int;
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      SELECT count(*) INTO c FROM public.codex_retired_ids;
    END;
    $do$;
  $q$,
  'service_role SELECT on codex_retired_ids succeeds'
);
SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      SET LOCAL ROLE service_role;
      INSERT INTO public.codex_retired_ids (entity_type, id, retired_by)
      VALUES ('feat', 'pgtap-retired-hardening', 'pgtap');
    END;
    $do$;
  $q$,
  'service_role INSERT on codex_retired_ids succeeds'
);

RESET ROLE;
SELECT throws_ok(
  $q$
    SELECT public.insert_table_row_from_jsonb_keys(
      'public.user_profiles'::regclass,
      jsonb_build_object('id', 'pgtap-disallowed-target')
    );
  $q$,
  '42501',
  NULL,
  'insert_table_row_from_jsonb_keys rejects public.user_profiles'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      PERFORM public.insert_user_library_row_with_quota(
        'powers',
        jsonb_build_object(
          'id', 'pgtap-power-mismatch',
          'user_id', '21000000-0000-4000-8000-000000000002',
          'name', 'Mismatch Power'
        )
      );
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated mismatched user_id is rejected'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      PERFORM public.insert_user_library_row_with_quota(
        'powers',
        jsonb_build_object(
          'id', 'pgtap-power-conflict',
          'userId', '21000000-0000-4000-8000-000000000001',
          'user_id', '21000000-0000-4000-8000-000000000002',
          'name', 'Conflict Power'
        )
      );
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'authenticated conflicting userId/user_id is rejected'
);

SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      PERFORM public.insert_user_library_row_with_quota(
        'powers',
        jsonb_build_object(
          'id', 'pgtap-power-empty-userid',
          'user_id', '',
          'userId', '21000000-0000-4000-8000-000000000001',
          'name', 'Empty user_id Power'
        )
      );
    END;
    $do$;
  $q$,
  'authenticated empty user_id with matching userId inserts'
);
SELECT is(
  (SELECT user_id FROM public.user_powers WHERE id = 'pgtap-power-empty-userid'),
  '21000000-0000-4000-8000-000000000001',
  'empty user_id payload stores auth.uid() on user_powers.user_id'
);

SELECT lives_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
      PERFORM set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      SET LOCAL ROLE authenticated;
      PERFORM public.insert_user_library_row_with_quota(
        'powers',
        jsonb_build_object(
          'id', 'pgtap-power-valid-owner',
          'user_id', '21000000-0000-4000-8000-000000000001',
          'name', 'Valid Owner Power'
        )
      );
    END;
    $do$;
  $q$,
  'authenticated valid user_id inserts'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.create_character_relational(text,jsonb,uuid)', 'EXECUTE'),
  'anon cannot EXECUTE create_character_relational'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.patch_character_relational(text,jsonb,text)', 'EXECUTE'),
  'anon cannot EXECUTE patch_character_relational'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.get_campaign_character_relational_document(text,text,text)', 'EXECUTE'),
  'anon cannot EXECUTE get_campaign_character_relational_document'
);

SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      PERFORM public.create_character_relational('pgtap-anon-char', '{}'::jsonb, NULL);
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'anon EXECUTE create_character_relational raises 42501'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      PERFORM public.patch_character_relational('qa-test-character-e4', '{}'::jsonb, NULL);
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'anon EXECUTE patch_character_relational raises 42501'
);
SELECT throws_ok(
  $q$
    DO $do$
    BEGIN
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
      SET LOCAL ROLE anon;
      PERFORM public.get_campaign_character_relational_document(
        'qa-test-campaign-e4',
        '21000000-0000-4000-8000-000000000001',
        'qa-test-character-e4'
      );
    END;
    $do$;
  $q$,
  '42501',
  NULL,
  'anon EXECUTE get_campaign_character_relational_document raises 42501'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is(
  public.patch_character_relational(
    'qa-test-character-e4',
    jsonb_build_object('name', 'Hijack'),
    NULL
  ) ->> 'status',
  'not_found',
  'cross-user patch_character_relational returns not_found'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '', true);

UPDATE public.campaigns
SET characters = jsonb_build_array(
  jsonb_build_object(
    'userId', '21000000-0000-4000-8000-000000000001',
    'characterId', 'qa-test-character-e4'
  )
)
WHERE id = 'qa-test-campaign-e4';

SELECT set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claims', '{"sub":"21000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is(
  public.get_campaign_character_relational_document(
    'qa-test-campaign-e4',
    '21000000-0000-4000-8000-000000000001',
    'qa-test-character-e4'
  ) ->> 'status',
  'private',
  'non-owner non-RM private-character campaign read returns private'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
