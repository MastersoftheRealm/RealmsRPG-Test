-- Contract: create_character_relational persists creator equipment on a fresh session
-- (app.skip_inventory_full_sync never set). Not run in CI; documents live-DB behavior.
BEGIN;

SELECT plan(2);

SELECT ok(
  current_setting('app.skip_inventory_full_sync', true) IS NULL,
  'skip_inventory flag unset on fresh session'
);

DO $gear$
DECLARE
  v_owner_id text;
  v_character_id text := 'pgtap-creator-gear-persist';
  v_request_id uuid := '40000000-0000-4000-8000-000000000001';
  v_document jsonb;
  v_result jsonb;
  v_inventory_count integer;
BEGIN
  SELECT user_id INTO v_owner_id FROM public.characters ORDER BY id LIMIT 1;
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'creator gear pgTAP requires one existing character owner';
  END IF;

  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_owner_id, 'role', 'authenticated')::text,
    true
  );

  v_document := jsonb_build_object(
    'name', 'Creator Gear Persist',
    'level', 1,
    'visibility', 'private',
    'equipment', jsonb_build_object(
      'weapons', jsonb_build_array(
        jsonb_build_object('id', 'pgtap-creator-blade', 'name', 'Creator Blade')
      ),
      'shields', '[]'::jsonb,
      'armor', '[]'::jsonb,
      'items', '[]'::jsonb,
      'accessories', '[]'::jsonb
    )
  );

  v_result := public.create_character_relational(
    v_character_id,
    v_document,
    v_request_id
  );
  IF v_result->>'status' <> 'created' OR v_result->>'id' <> v_character_id THEN
    RAISE EXCEPTION 'create_character_relational failed: %', v_result;
  END IF;

  SELECT count(*)::integer INTO v_inventory_count
  FROM public.character_inventory
  WHERE character_id = v_character_id;

  IF v_inventory_count <> 1 THEN
    RAISE EXCEPTION 'expected 1 inventory row after create, got %', v_inventory_count;
  END IF;
END;
$gear$;

SELECT pass('create_character_relational persisted one weapon on fresh session');

SELECT * FROM finish();
ROLLBACK;