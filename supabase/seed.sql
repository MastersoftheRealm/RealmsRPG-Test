-- Local synthetic QA fixtures only (@example.test). Refuses non-fixture auth.users emails.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM auth.users
    WHERE email IS NULL
       OR btrim(email) = ''
       OR lower(email) NOT LIKE '%@example.test'
  ) THEN
    RAISE EXCEPTION 'seed.sql refused: auth.users contains a non-fixture email';
  END IF;
END $$;

INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change,
  phone_change,
  phone_change_token,
  email_change_token_current,
  reauthentication_token,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
VALUES
  (
    '00000000-0000-0000-0000-000000000000'::uuid,
    '21000000-0000-4000-8000-000000000001'::uuid,
    'authenticated',
    'authenticated',
    'qa.owner@example.test',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000'::uuid,
    '21000000-0000-4000-8000-000000000002'::uuid,
    'authenticated',
    'authenticated',
    'qa.member@example.test',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000'::uuid,
    '21000000-0000-4000-8000-000000000003'::uuid,
    'authenticated',
    'authenticated',
    'qa.lead@example.test',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  )
ON CONFLICT (id) DO NOTHING;

SELECT set_config('request.jwt.claim.role', 'service_role', false);

INSERT INTO public.user_profiles (
  id,
  email,
  display_name,
  username,
  username_display,
  role,
  created_at,
  updated_at
)
VALUES
  (
    '21000000-0000-4000-8000-000000000001',
    'qa.owner@example.test',
    'QA Owner',
    'qa_owner',
    'qa_owner',
    'new_player',
    now(),
    now()
  ),
  (
    '21000000-0000-4000-8000-000000000002',
    'qa.member@example.test',
    'QA Member',
    'qa_member',
    'qa_member',
    'playtester',
    now(),
    now()
  ),
  (
    '21000000-0000-4000-8000-000000000003',
    'qa.lead@example.test',
    'QA Lead',
    'qa_lead',
    'qa_lead',
    'admin',
    now(),
    now()
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.usernames (username, user_id)
VALUES
  ('qa_owner', '21000000-0000-4000-8000-000000000001'),
  ('qa_member', '21000000-0000-4000-8000-000000000002'),
  ('qa_lead', '21000000-0000-4000-8000-000000000003')
ON CONFLICT (username) DO NOTHING;

INSERT INTO public.campaigns (
  id,
  owner_id,
  name,
  invite_code,
  characters,
  owner_username
)
VALUES (
  'qa-test-campaign-e4',
  '21000000-0000-4000-8000-000000000001',
  'QA Test Campaign',
  'QATESTE4',
  '[]'::jsonb,
  'qa_owner'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.campaign_members (campaign_id, user_id)
VALUES
  ('qa-test-campaign-e4', '21000000-0000-4000-8000-000000000001'),
  ('qa-test-campaign-e4', '21000000-0000-4000-8000-000000000002')
ON CONFLICT (campaign_id, user_id) DO NOTHING;

INSERT INTO public.characters (id, user_id, name)
VALUES (
  'qa-test-character-e4',
  '21000000-0000-4000-8000-000000000001',
  'QA Test Character'
)
ON CONFLICT (id) DO NOTHING;