-- Synthetic local seed verification (runs after supabase db reset applies supabase/seed.sql).
BEGIN;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgtap SCHEMA extensions;
SELECT plan(14);

SELECT is(
  (SELECT count(*)::int FROM auth.users WHERE lower(email) LIKE '%@example.test'),
  3,
  '3 fixture auth.users rows'
);

SELECT is(
  (SELECT count(*)::int FROM public.user_profiles WHERE id LIKE '21000000-0000-4000-8000-%'),
  3,
  '3 seeded user_profiles'
);

SELECT is(
  (SELECT count(*)::int FROM public.usernames WHERE username IN ('qa_owner', 'qa_member', 'qa_lead')),
  3,
  '3 seeded usernames'
);

SELECT is(
  (SELECT count(*)::int FROM public.campaigns WHERE id = 'qa-test-campaign-e4'),
  1,
  '1 seeded campaign'
);

SELECT is(
  (SELECT count(*)::int FROM public.campaign_members WHERE campaign_id = 'qa-test-campaign-e4'),
  2,
  '2 seeded campaign_members'
);

SELECT is(
  (SELECT count(*)::int FROM public.characters WHERE id = 'qa-test-character-e4'),
  1,
  '1 seeded character'
);

SELECT is((SELECT count(*)::int FROM public.role_policies), 0, 'role_policies stays empty');
SELECT is((SELECT count(*)::int FROM public.core_rules), 0, 'core_rules stays empty');

SELECT is(
  (SELECT count(*)::int FROM auth.users WHERE id = '21000000-0000-4000-8000-000000000001'::uuid),
  1,
  'qa owner auth user present'
);

SELECT is(
  (SELECT role::text FROM public.user_profiles WHERE id = '21000000-0000-4000-8000-000000000003'),
  'admin',
  'qa lead has admin role'
);

-- Idempotent re-apply of supabase/seed.sql leaves counts unchanged.
\i supabase/seed.sql

SELECT is(
  (SELECT count(*)::int FROM auth.users WHERE lower(email) LIKE '%@example.test'),
  3,
  'auth.users count unchanged after re-seed'
);

SELECT is(
  (SELECT count(*)::int FROM public.user_profiles WHERE id LIKE '21000000-0000-4000-8000-%'),
  3,
  'user_profiles count unchanged after re-seed'
);

SELECT is(
  (SELECT count(*)::int FROM public.campaign_members WHERE campaign_id = 'qa-test-campaign-e4'),
  2,
  'campaign_members count unchanged after re-seed'
);

SELECT is(
  (SELECT count(*)::int FROM public.characters WHERE id = 'qa-test-character-e4'),
  1,
  'characters count unchanged after re-seed'
);

SELECT * FROM finish();
ROLLBACK;