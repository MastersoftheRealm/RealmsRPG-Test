-- Satisfy characters.user_id → user_profiles FK for inventory CAS pgTAP fixtures.
INSERT INTO public.user_profiles (id, display_name, created_at, updated_at)
VALUES
  (
    '10000000-0000-4000-8000-000000000099',
    'pgtap-inventory-owner',
    now() AT TIME ZONE 'UTC',
    now() AT TIME ZONE 'UTC'
  ),
  (
    '10000000-0000-4000-8000-0000000000aa',
    'pgtap-inventory-role',
    now() AT TIME ZONE 'UTC',
    now() AT TIME ZONE 'UTC'
  )
ON CONFLICT (id) DO NOTHING;