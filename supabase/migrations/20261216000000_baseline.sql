-- Public and private schema extracted from the Dec 1 pg_dump.
-- Get the dump with: git show 47902823:sql/schema/0000_baseline_2026-12-01.sql > dump.sql
-- dump sha256: 30b57618d69da420245baba2fa0e312db276e034e5de55ef483867283809b3a7
-- sha256 of scripts/fixtures/catalog-export-2026-12-15.sha256: 1f73d73a1f576abcd6912fda292b8b563e97176f2824c4468d99de883712594a
-- The local Supabase image already owns auth, storage, realtime, extensions and vault.
-- GRANT, REVOKE and default-privilege statements are not copied.
-- Privileges and ensure_rls: 20261216000100_grants.sql.
-- Buckets, storage.objects policies and supabase_realtime membership: 20261216000101_storage.sql.

SET check_function_bodies = false;

--
-- Name: private; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA private;

--
-- Name: UserRole; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."UserRole" AS ENUM (
    'new_player',
    'playtester',
    'developer',
    'admin'
);

--
-- Name: realms_image_category; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.realms_image_category AS ENUM (
    'species',
    'creature',
    'weapon',
    'armor',
    'shield',
    'equipment',
    'power',
    'technique'
);

--
-- Name: auth_is_campaign_owner(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.auth_is_campaign_owner(p_campaign_id text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.campaigns c
    WHERE c.id = p_campaign_id
      AND c.owner_id = (select auth.uid())::text
  );
$$;

--
-- Name: auth_is_campaign_participant(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.auth_is_campaign_participant(p_campaign_id text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.campaigns c
    WHERE c.id = p_campaign_id
      AND (
        c.owner_id = (select auth.uid())::text
        OR EXISTS (
          SELECT 1 FROM public.campaign_members m
          WHERE m.campaign_id = c.id
            AND m.user_id = (select auth.uid())::text
        )
      )
  );
$$;

--
-- Name: auth_is_vtt_campaign_owner(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.auth_is_vtt_campaign_owner(p_campaign_id text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.campaigns c
    WHERE c.id = p_campaign_id
      AND c.owner_id = (select auth.uid())::text
  );
$$;

--
-- Name: auth_is_vtt_campaign_participant(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.auth_is_vtt_campaign_participant(p_campaign_id text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.campaigns c
    WHERE c.id = p_campaign_id
      AND (
        c.owner_id = (select auth.uid())::text
        OR EXISTS (
          SELECT 1
          FROM public.campaign_members m
          WHERE m.campaign_id = c.id
            AND m.user_id = (select auth.uid())::text
        )
      )
  );
$$;

--
-- Name: campaign_roster_user_joined(text, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.campaign_roster_user_joined(p_campaign_id text, p_user_id text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT p_user_id IS NOT NULL
    AND btrim(p_user_id) <> ''
    AND EXISTS (
      SELECT 1
      FROM public.campaigns c
      WHERE c.id = p_campaign_id
        AND (
          c.owner_id = p_user_id
          OR EXISTS (
            SELECT 1
            FROM public.campaign_members m
            WHERE m.campaign_id = c.id
              AND m.user_id = p_user_id
          )
        )
    );
$$;

--
-- Name: enforce_campaign_roster_members(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.enforce_campaign_roster_members() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  new_entry jsonb;
  new_user text;
  new_character text;
  actor text;
BEGIN
  IF NEW.characters IS NULL OR jsonb_typeof(NEW.characters) <> 'array' THEN
    RAISE EXCEPTION 'campaign roster must be a json array'
      USING ERRCODE = '23514';
  END IF;

  actor := (SELECT auth.uid())::text;

  FOR new_entry IN
    SELECT value FROM jsonb_array_elements(NEW.characters)
  LOOP
    IF jsonb_typeof(new_entry) <> 'object' THEN
      RAISE EXCEPTION 'campaign roster entries must be objects'
        USING ERRCODE = '23514';
    END IF;

    new_user := COALESCE(new_entry->>'userId', new_entry->>'user_id');
    new_character := COALESCE(new_entry->>'characterId', new_entry->>'character_id');

    IF new_user IS NULL OR btrim(new_user) = ''
       OR new_character IS NULL OR btrim(new_character) = '' THEN
      RAISE EXCEPTION 'campaign roster entry is missing user or character id'
        USING ERRCODE = '23514';
    END IF;

    IF TG_OP = 'UPDATE' AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(
        CASE
          WHEN OLD.characters IS NULL THEN '[]'::jsonb
          WHEN jsonb_typeof(OLD.characters) = 'array' THEN OLD.characters
          ELSE '[]'::jsonb
        END
      ) AS old_entry
      WHERE COALESCE(old_entry->>'userId', old_entry->>'user_id') = new_user
        AND COALESCE(old_entry->>'characterId', old_entry->>'character_id') = new_character
    ) THEN
      CONTINUE;
    END IF;

    IF actor IS NOT NULL AND new_user IS DISTINCT FROM actor THEN
      RAISE EXCEPTION 'roster can only add your own characters'
        USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.characters ch
      WHERE ch.id = new_character
        AND ch.user_id = new_user
    ) THEN
      RAISE EXCEPTION 'roster character is not owned by that user'
        USING ERRCODE = '42501';
    END IF;

    IF new_user IS DISTINCT FROM NEW.owner_id AND NOT EXISTS (
      SELECT 1
      FROM public.campaign_members m
      WHERE m.campaign_id = NEW.id
        AND m.user_id = new_user
    ) THEN
      RAISE EXCEPTION 'roster user has not joined this campaign'
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

--
-- Name: _official_power_rebuilt_mechanic_part_names(boolean, text, integer, text, text, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._official_power_rebuilt_mechanic_part_names(p_is_reaction boolean, p_action_type text, p_range_steps integer, p_area_type text, p_duration_type text, p_payload_duration jsonb, p_damage jsonb) RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT array_remove(
    ARRAY[]::text[]
    || CASE WHEN COALESCE(p_is_reaction, false) THEN ARRAY['Power Reaction'] ELSE ARRAY[]::text[] END
    || CASE p_action_type
         WHEN 'quick' THEN ARRAY['Power Quick or Free Action']
         WHEN 'free' THEN ARRAY['Power Quick or Free Action']
         WHEN 'long3' THEN ARRAY['Power Long Action']
         WHEN 'long4' THEN ARRAY['Power Long Action']
         ELSE ARRAY[]::text[]
       END
    || CASE WHEN COALESCE(p_range_steps, 0) > 0 THEN ARRAY['Power Range'] ELSE ARRAY[]::text[] END
    || CASE p_area_type
         WHEN 'sphere' THEN ARRAY['Sphere of Effect']
         WHEN 'cylinder' THEN ARRAY['Cylinder of Effect']
         WHEN 'cone' THEN ARRAY['Cone of Effect']
         WHEN 'line' THEN ARRAY['Line of Effect']
         WHEN 'trail' THEN ARRAY['Trail of Effect']
         ELSE ARRAY[]::text[]
       END
    || CASE p_duration_type
         WHEN 'rounds' THEN ARRAY['Duration (Round)']
         WHEN 'minutes' THEN ARRAY['Duration (Minute)']
         WHEN 'hours' THEN ARRAY['Duration (Hour)']
         WHEN 'days' THEN ARRAY['Duration (Days)']
         WHEN 'permanent' THEN ARRAY['Duration (Permanent)']
         ELSE ARRAY[]::text[] END
    || CASE WHEN COALESCE((p_payload_duration->>'focus')::boolean, false)
         THEN ARRAY['Focus for Duration'] ELSE ARRAY[]::text[] END
    || CASE WHEN COALESCE((p_payload_duration->>'noHarm')::boolean, false)
         THEN ARRAY['No Harm or Adaptation for Duration'] ELSE ARRAY[]::text[] END
    || CASE WHEN COALESCE((p_payload_duration->>'endsOnActivation')::boolean, false)
         THEN ARRAY['Duration Ends On Activation'] ELSE ARRAY[]::text[] END
    || CASE WHEN COALESCE((p_payload_duration->>'sustain')::int, 0) > 0
         THEN ARRAY['Sustain for Duration'] ELSE ARRAY[]::text[] END
    || COALESCE(
         (
           SELECT array_agg(DISTINCT mapped.name)
           FROM jsonb_array_elements(COALESCE(p_damage, '[]'::jsonb)) AS d(elem)
           CROSS JOIN LATERAL (
             SELECT CASE lower(elem->>'type')
               WHEN 'fire' THEN 'Elemental Damage'
               WHEN 'cold' THEN 'Elemental Damage'
               WHEN 'ice' THEN 'Elemental Damage'
               WHEN 'lightning' THEN 'Elemental Damage'
               WHEN 'acid' THEN 'Elemental Damage'
               WHEN 'poison' THEN 'Poison or Necrotic Damage'
               WHEN 'necrotic' THEN 'Poison or Necrotic Damage'
               WHEN 'sonic' THEN 'Sonic Damage'
               WHEN 'spiritual' THEN 'Spiritual Damage'
               WHEN 'psychic' THEN 'Psychic Damage'
               WHEN 'physical' THEN 'Physical Damage'
               WHEN 'bludgeoning' THEN 'Physical Damage'
               WHEN 'piercing' THEN 'Physical Damage'
               WHEN 'slashing' THEN 'Physical Damage'
               WHEN 'magic' THEN 'Magic Damage'
               WHEN 'light' THEN 'Light Damage'
               ELSE NULL
             END AS name
           ) mapped
           WHERE mapped.name IS NOT NULL
             AND COALESCE(elem->>'type', 'none') <> 'none'
             AND COALESCE((elem->>'amount')::int, 0) > 0
             AND COALESCE((elem->>'size')::int, 0) >= 4
         ),
         ARRAY[]::text[]
       )
    || CASE
         WHEN COALESCE(
           (
             SELECT SUM(COALESCE((elem->>'amount')::int, 0))
             FROM jsonb_array_elements(COALESCE(p_damage, '[]'::jsonb)) AS d(elem)
             WHERE COALESCE(elem->>'type', 'none') <> 'none'
               AND COALESCE((elem->>'amount')::int, 0) > 0
               AND COALESCE((elem->>'size')::int, 0) >= 4
           ), 0) > 1
         AND COALESCE(
           (
             SELECT MAX(COALESCE((elem->>'size')::int, 0))
             FROM jsonb_array_elements(COALESCE(p_damage, '[]'::jsonb)) AS d(elem)
             WHERE COALESCE(elem->>'type', 'none') <> 'none'
               AND COALESCE((elem->>'amount')::int, 0) > 0
               AND COALESCE((elem->>'size')::int, 0) >= 4
           ), 0) >= 4
         THEN ARRAY['Power Split Damage Dice', 'Split Damage Dice']
         ELSE ARRAY[]::text[]
       END,
    NULL
  );
$$;

--
-- Name: add_campaign_character_relational(text, text, text, jsonb, text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.add_campaign_character_relational(p_actor_id text, p_campaign_id text, p_character_id text, p_roster_entry jsonb, p_expected_updated_at text, p_max_campaign_characters integer, p_owner_max_characters integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_campaign public.campaigns%ROWTYPE;
  v_character public.characters%ROWTYPE;
  v_roster jsonb;
  v_entry jsonb;
  v_document jsonb;
  v_now timestamp without time zone;
  v_visibility_updated boolean := false;
BEGIN
  IF nullif(p_actor_id,'') IS NULL OR nullif(p_campaign_id,'') IS NULL
     OR nullif(p_character_id,'') IS NULL
     OR jsonb_typeof(p_roster_entry) IS DISTINCT FROM 'object'
     OR p_max_campaign_characters < 1 OR p_owner_max_characters < 1 THEN
    RAISE EXCEPTION 'Invalid campaign add input' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','campaign_not_found');
  END IF;
  IF v_campaign.owner_id IS DISTINCT FROM p_actor_id THEN
    RETURN jsonb_build_object('status','forbidden');
  END IF;

  SELECT * INTO v_character
  FROM public.characters
  WHERE id = p_character_id AND user_id = p_actor_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','character_not_found');
  END IF;
  IF p_expected_updated_at IS NOT NULL
     AND v_character.updated_at IS DISTINCT FROM
       (p_expected_updated_at::timestamptz AT TIME ZONE 'UTC') THEN
    RETURN jsonb_build_object('status','conflict');
  END IF;

  v_roster := CASE WHEN jsonb_typeof(v_campaign.characters) = 'array'
    THEN v_campaign.characters ELSE '[]'::jsonb END;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_roster) AS roster(entry)
    WHERE coalesce(entry->>'userId', entry->>'user_id') = p_actor_id
      AND coalesce(entry->>'characterId', entry->>'character_id') = p_character_id
  ) THEN
    RETURN jsonb_build_object('status','already_in_campaign');
  END IF;
  IF jsonb_array_length(v_roster) >= p_max_campaign_characters THEN
    RETURN jsonb_build_object('status','campaign_full');
  END IF;
  IF (
    SELECT count(*) FROM jsonb_array_elements(v_roster) AS roster(entry)
    WHERE coalesce(entry->>'userId', entry->>'user_id') = p_actor_id
  ) >= p_owner_max_characters THEN
    RETURN jsonb_build_object('status','character_limit');
  END IF;

  v_entry := p_roster_entry || jsonb_build_object(
    'userId', p_actor_id,
    'characterId', p_character_id
  );
  INSERT INTO public.campaign_members (campaign_id, user_id)
  VALUES (v_campaign.id, p_actor_id)
  ON CONFLICT (campaign_id, user_id) DO NOTHING;
  UPDATE public.campaigns
  SET characters = v_roster || jsonb_build_array(v_entry)
  WHERE id = v_campaign.id;

  IF coalesce(v_character.visibility,'private') NOT IN ('campaign','public') THEN
    v_document := public.get_character_relational_document(p_character_id);
    v_document := jsonb_set(v_document, '{visibility}', '"campaign"'::jsonb, true);
    v_now := greatest(
      clock_timestamp() AT TIME ZONE 'UTC',
      coalesce(v_character.updated_at, clock_timestamp() AT TIME ZONE 'UTC')
        + interval '1 millisecond'
    )::timestamp(3);
    PERFORM public.apply_character_relational_document(p_character_id, v_document, v_now);
    v_visibility_updated := true;
  END IF;

  RETURN jsonb_build_object('status','updated','visibilityUpdated',v_visibility_updated);
END;
$$;

--
-- Name: apply_character_inventory_patch(text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_character_inventory_patch(p_character_id text, p_owner_id text, p_patch jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_op jsonb;
  v_bucket text;
  v_category text;
  v_slot text;
  v_row public.character_inventory;
  v_row_id uuid;
  v_item jsonb;
  v_expected jsonb;
  v_position integer;
  v_max integer;
  v_plan jsonb[] := ARRAY[]::jsonb[];
  v_step jsonb;
  v_created jsonb := '[]'::jsonb;
  v_type record;
  v_description record;
  v_name text;
  v_quantity integer;
  v_equipped boolean;
  v_cost numeric;
  v_inv_row record;
  v_current_pos integer;
BEGIN
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_patch->'ops') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'inventoryPatch must be an object with ops array'
      USING ERRCODE = '22023';
  END IF;

  -- Phase 1: validate every op (no writes).
  FOR v_op IN SELECT value FROM jsonb_array_elements(p_patch->'ops') LOOP
    IF v_op->>'op' NOT IN ('add','update','remove','reorder') THEN
      RAISE EXCEPTION 'Unknown inventory patch op %', v_op->>'op' USING ERRCODE = '22023';
    END IF;
    v_bucket := v_op->>'bucket';
    IF v_bucket NOT IN ('weapons','shields','armor','items','accessories','mainHand','offHand') THEN
      RAISE EXCEPTION 'Unknown inventory patch bucket %', v_bucket USING ERRCODE = '22023';
    END IF;
    SELECT p_category, p_slot INTO v_category, v_slot
    FROM public.inventory_patch_bucket_category(v_bucket);

    IF v_op->>'op' = 'add' THEN
      v_item := v_op->'item';
      IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Add op requires item object' USING ERRCODE = '22023';
      END IF;
      IF nullif(v_op->>'inventoryRowId','') IS NOT NULL THEN
        PERFORM 1 FROM public.character_inventory
        WHERE inventory_row_id = (v_op->>'inventoryRowId')::uuid;
        IF FOUND THEN
          RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'inventory_cas_conflict';
        END IF;
      END IF;
      v_plan := v_plan || jsonb_build_object('op', v_op);
      CONTINUE;
    END IF;

    v_row_id := nullif(v_op->>'inventoryRowId','')::uuid;
    IF v_row_id IS NULL THEN
      RAISE EXCEPTION 'Inventory patch row requires inventoryRowId' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_row
    FROM public.character_inventory i
    WHERE i.character_id = p_character_id AND i.inventory_row_id = v_row_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'inventory_cas_conflict';
    END IF;

    v_expected := v_op->'expected';
    IF jsonb_typeof(v_expected) IS DISTINCT FROM 'object'
       OR public.inventory_row_cas_snapshot(v_row) IS DISTINCT FROM v_expected THEN
      RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'inventory_cas_conflict';
    END IF;

    IF v_bucket IN ('mainHand','offHand') AND v_row.slot IS DISTINCT FROM v_bucket THEN
      RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'inventory_cas_conflict';
    END IF;

    IF v_row.category IS DISTINCT FROM v_category
       OR (v_slot IS NOT NULL AND v_row.slot IS DISTINCT FROM v_slot AND v_bucket NOT IN ('mainHand','offHand')) THEN
      RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'inventory_cas_conflict';
    END IF;

    v_plan := v_plan || jsonb_build_object('op', v_op, 'row', to_jsonb(v_row));
  END LOOP;

  -- Phase 2: apply (still same transaction; any failure aborts all).
  FOREACH v_step IN ARRAY v_plan LOOP
    v_op := v_step->'op';

    IF v_op->>'op' = 'add' THEN
      v_bucket := v_op->>'bucket';
      SELECT p_category, p_slot INTO v_category, v_slot
      FROM public.inventory_patch_bucket_category(v_bucket);
      v_item := v_op->'item';
      IF v_bucket IN ('mainHand','offHand') AND jsonb_typeof(v_item) = 'object' THEN
        v_item := v_item || jsonb_build_object('type', coalesce(v_item->>'type', 'weapon'));
      END IF;
      IF nullif(v_op->>'inventoryRowId','') IS NOT NULL AND jsonb_typeof(v_item) = 'object' THEN
        v_item := v_item || jsonb_build_object('inventoryRowId', v_op->>'inventoryRowId');
      END IF;
      IF nullif(v_op->>'position','') IS NOT NULL THEN
        v_position := (v_op->>'position')::integer;
        FOR v_inv_row IN
          SELECT inventory_row_id, position
          FROM public.character_inventory
          WHERE character_id = p_character_id AND category = v_category
            AND slot IS NOT DISTINCT FROM v_slot
            AND position >= v_position
          ORDER BY position DESC
        LOOP
          UPDATE public.character_inventory
          SET position = v_inv_row.position + 1
          WHERE inventory_row_id = v_inv_row.inventory_row_id;
        END LOOP;
      ELSE
        SELECT coalesce(max(position),0) + 1 INTO v_position
        FROM public.character_inventory
        WHERE character_id = p_character_id AND category = v_category
          AND slot IS NOT DISTINCT FROM v_slot;
      END IF;
      IF v_bucket IN ('mainHand','offHand') THEN
        DELETE FROM public.character_inventory
        WHERE character_id = p_character_id AND slot = v_bucket;
        v_position := 1;
      END IF;
      PERFORM public.insert_character_inventory_item(
        p_character_id, p_owner_id, v_category, v_position, v_item, v_slot);
      v_row_id := nullif(v_op->>'inventoryRowId','')::uuid;
      IF v_row_id IS NULL AND jsonb_typeof(v_item) = 'object' THEN
        v_row_id := nullif(v_item->>'inventoryRowId','')::uuid;
      END IF;
      IF v_row_id IS NULL THEN
        SELECT inventory_row_id INTO v_row_id
        FROM public.character_inventory
        WHERE character_id = p_character_id AND category = v_category
          AND slot IS NOT DISTINCT FROM v_slot AND position = v_position
        ORDER BY inventory_row_id LIMIT 1;
      END IF;
      IF v_row_id IS NOT NULL THEN
        v_created := v_created || jsonb_build_array(jsonb_build_object(
          'inventoryRowId', v_row_id,
          'bucket', v_bucket,
          'position', v_position
        ));
      END IF;
      CONTINUE;
    END IF;

    v_row := jsonb_populate_record(NULL::public.character_inventory, v_step->'row');
    v_row_id := v_row.inventory_row_id;
    v_item := coalesce(v_op->'item', '{}'::jsonb);

    IF v_op->>'op' = 'remove' THEN
      DELETE FROM public.character_inventory
      WHERE character_id = p_character_id AND inventory_row_id = v_row_id;
      CONTINUE;
    END IF;

    IF v_op->>'op' = 'update' THEN
      v_quantity := v_row.quantity;
      v_equipped := v_row.equipped;
      v_name := v_row.name_snapshot;
      IF v_item ? 'quantity' THEN
        v_quantity := coalesce(nullif(v_item->>'quantity','')::integer, 1);
      END IF;
      IF v_item ? 'equipped' THEN
        v_equipped := coalesce(nullif(v_item->>'equipped','')::boolean, false);
      END IF;
      IF v_item ? 'name' THEN
        v_name := nullif(v_item->>'name', '');
      END IF;
      SELECT * INTO v_type FROM public.inventory_patch_field_clear(v_item, 'type');
      SELECT * INTO v_description FROM public.inventory_patch_field_clear(v_item, 'description');
      v_cost := v_row.cost_snapshot;
      IF v_item ? 'cost' THEN
        IF v_item->'cost' = 'null'::jsonb THEN
          v_cost := NULL;
        ELSE
          v_cost := nullif(v_item->>'cost','')::numeric;
        END IF;
      END IF;
      UPDATE public.character_inventory
      SET quantity = v_quantity,
          equipped = v_equipped,
          name_snapshot = v_name,
          custom_type = CASE WHEN v_type.p_clear THEN NULL
            WHEN v_type.p_value IS NOT NULL THEN v_type.p_value
            ELSE custom_type END,
          custom_description = CASE WHEN v_description.p_clear THEN NULL
            WHEN v_description.p_value IS NOT NULL THEN v_description.p_value
            ELSE custom_description END,
          cost_snapshot = v_cost
      WHERE character_id = p_character_id AND inventory_row_id = v_row_id;
      CONTINUE;
    END IF;

    IF v_op->>'op' = 'reorder' THEN
      v_position := (v_op->>'position')::integer;
      IF v_position IS NULL OR v_position < 1 THEN
        RAISE EXCEPTION 'Reorder position must be >= 1' USING ERRCODE = '22023';
      END IF;

      SELECT position INTO v_current_pos
      FROM public.character_inventory
      WHERE character_id = p_character_id AND inventory_row_id = v_row_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'inventory_cas_conflict';
      END IF;
      IF v_current_pos = v_position THEN
        CONTINUE;
      END IF;

      SELECT coalesce(max(position), 0) INTO v_max
      FROM public.character_inventory
      WHERE character_id = p_character_id AND category = v_row.category
        AND slot IS NOT DISTINCT FROM v_row.slot;
      IF v_position > v_max + (CASE WHEN v_current_pos > v_position THEN 0 ELSE 1 END) THEN
        RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'inventory_cas_conflict';
      END IF;

      UPDATE public.character_inventory
      SET position = v_max + 100000
      WHERE character_id = p_character_id AND inventory_row_id = v_row_id;

      IF v_current_pos < v_position THEN
        FOR v_inv_row IN
          SELECT inventory_row_id, position
          FROM public.character_inventory
          WHERE character_id = p_character_id AND category = v_row.category
            AND slot IS NOT DISTINCT FROM v_row.slot
            AND position > v_current_pos AND position <= v_position
            AND inventory_row_id IS DISTINCT FROM v_row_id
          ORDER BY position ASC
        LOOP
          UPDATE public.character_inventory
          SET position = v_inv_row.position - 1
          WHERE inventory_row_id = v_inv_row.inventory_row_id;
        END LOOP;
      ELSIF v_current_pos > v_position THEN
        FOR v_inv_row IN
          SELECT inventory_row_id, position
          FROM public.character_inventory
          WHERE character_id = p_character_id AND category = v_row.category
            AND slot IS NOT DISTINCT FROM v_row.slot
            AND position >= v_position AND position < v_current_pos
            AND inventory_row_id IS DISTINCT FROM v_row_id
          ORDER BY position DESC
        LOOP
          UPDATE public.character_inventory
          SET position = v_inv_row.position + 1
          WHERE inventory_row_id = v_inv_row.inventory_row_id;
        END LOOP;
      END IF;

      UPDATE public.character_inventory
      SET position = v_position
      WHERE character_id = p_character_id AND inventory_row_id = v_row_id;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('createdRows', v_created);
END;
$$;

--
-- Name: apply_character_relational_document(text, jsonb, timestamp without time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_character_relational_document(p_character_id text, p_document jsonb, p_updated_at timestamp without time zone) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_row public.characters%ROWTYPE;
  v_document jsonb;
  v_archetype_name text;
  v_previous_compat text;
BEGIN
  p_updated_at := p_updated_at::timestamp(3);
  SELECT * INTO STRICT v_row FROM public.characters WHERE id = p_character_id;
  PERFORM public.assert_character_document_mapped(p_document);

  SELECT a.name INTO v_archetype_name
  FROM public.codex_archetypes a
  WHERE a.id = coalesce(
    nullif(p_document->>'archetypePathId',''),
    nullif(p_document#>>'{archetype,id}','')
  );
  v_archetype_name := coalesce(
    v_archetype_name,
    nullif(p_document#>>'{archetype,name}',''),
    initcap(replace(nullif(p_document#>>'{archetype,type}',''), '-', ' '))
  );

  v_document := p_document || jsonb_build_object(
    'id', v_row.id,
    'userId', v_row.user_id,
    'createdAt', coalesce(p_document->'createdAt', to_jsonb(v_row.created_at)),
    'updatedAt', to_jsonb(p_updated_at)
  );

  v_previous_compat := current_setting('app.character_compat_sync', true);
  PERFORM set_config('app.character_compat_sync','on',true);

  PERFORM public.sync_character_scalar_columns(p_character_id, v_document);
  PERFORM public.sync_character_cutover_scalars(p_character_id, v_document);
  PERFORM public.sync_character_child_tables(p_character_id, v_document);

  UPDATE public.characters SET
    updated_at = p_updated_at,
    name = coalesce(nullif(v_document->>'name',''), 'Unnamed'),
    level = coalesce(nullif(v_document->>'level','')::integer, 1),
    archetype_name = v_archetype_name,
    ancestry_name = coalesce(
      nullif(v_document#>>'{ancestry,name}',''),
      nullif(v_document->>'species','')
    ),
    status = nullif(v_document->>'status',''),
    visibility = coalesce(nullif(v_document->>'visibility',''), 'private')
  WHERE id = p_character_id;

  v_document := public.get_character_relational_document(p_character_id);
  IF v_document IS NULL THEN
    RAISE EXCEPTION 'Character % not found after relational projection', p_character_id
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM set_config('app.character_compat_sync',coalesce(v_previous_compat,''),true);
  RETURN v_document;
END;
$$;

--
-- Name: assert_account_create_quota(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assert_account_create_quota(p_user_id text, p_resource text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_role public."UserRole";
  v_limits record;
  v_count integer;
  v_max integer;
BEGIN
  IF nullif(p_user_id, '') IS NULL THEN
    RAISE EXCEPTION 'User id is required' USING ERRCODE = '22023';
  END IF;

  SELECT role INTO v_role
  FROM public.user_profiles
  WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_limits FROM public.role_policy_limits_for_role(v_role) LIMIT 1;

  CASE p_resource
    WHEN 'characters' THEN
      v_max := v_limits.max_characters;
      SELECT count(*)::integer INTO v_count
      FROM public.characters
      WHERE user_id = p_user_id;
    WHEN 'custom_powers' THEN
      v_max := v_limits.max_custom_powers;
      SELECT count(*)::integer INTO v_count
      FROM public.user_powers
      WHERE user_id = p_user_id;
    WHEN 'custom_techniques' THEN
      v_max := v_limits.max_custom_techniques;
      SELECT count(*)::integer INTO v_count
      FROM (
        SELECT 1 FROM public.user_techniques WHERE user_id = p_user_id
        UNION ALL
        SELECT 1 FROM public.user_empowered_techniques WHERE user_id = p_user_id
      ) AS technique_rows;
    WHEN 'custom_armaments' THEN
      v_max := v_limits.max_custom_armaments;
      SELECT count(*)::integer INTO v_count
      FROM public.user_items
      WHERE user_id = p_user_id;
    WHEN 'custom_creatures' THEN
      v_max := v_limits.max_custom_creatures;
      SELECT count(*)::integer INTO v_count
      FROM public.user_creatures
      WHERE user_id = p_user_id;
    ELSE
      RAISE EXCEPTION 'Unknown quota resource %', p_resource USING ERRCODE = '22023';
  END CASE;

  IF v_count >= v_max THEN
    RAISE EXCEPTION USING
      ERRCODE = 'P0001',
      MESSAGE = 'ROLE_QUOTA_EXCEEDED',
      DETAIL = json_build_object(
        'resource', p_resource,
        'role', v_role::text,
        'currentCount', v_count,
        'maxAllowed', v_max
      )::text;
  END IF;
END;
$$;

--
-- Name: assert_character_document_mapped(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assert_character_document_mapped(p_document jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_bad text;
  v_shape record;
BEGIN
  IF jsonb_typeof(p_document) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Character document must be an object' USING ERRCODE = '22023';
  END IF;
  SELECT key INTO v_bad FROM jsonb_object_keys(p_document) key
  WHERE key <> ALL (ARRAY[
    'id','userId','name','level','status','visibility','createdAt','updatedAt',
    'lastPlayedAt','portrait','portraitUrl','portrait_url','gender','xp',
    'experience','description','notes','namedNotes','backstory','appearance',
    'archetypeDesc','weight','height','age','abilities','baseAbilities',
    'ancestryAbilities','defenseVals','defenseSkills','healthPoints',
    'energyPoints','currentHealth','currentEnergy','actionPoints','health',
    'energy','speedBase','evasionBase','innateEnergy','skills','archetype',
    'archetypePathId','mart_prof','pow_prof','martialProficiency',
    'powerProficiency','mart_abil','pow_abil','archetypeChoices','feats',
    'archetypeFeats','techniques','powers','traits','traitUses',
    'traitCustomizations','stateUsesCurrent','unarmedProwess','equipment',
    'currency','trainingPointsSpent','proficiencies','allies',
    'organizations','speedDisplayUnit','libraryTabVisibility',
    'librarySectionVisibility','notesSectionOrder','notesSectionVisibility',
    'tempModifiers',
    'ancestry','species','conditions','health_energy_points','creationMode',
    'allTraits','_displayFeats','speciesTraits','defenses','defenseBonuses',
    'speed','evasion','armor'
  ]) LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Unmapped character key: %', v_bad USING ERRCODE = '22023';
  END IF;

  FOR v_shape IN SELECT * FROM (VALUES
    ('archetype', ARRAY['id','type']::text[]),
    ('ancestry', ARRAY['id','name','size','speed','selectedTraits','selectedFlaw',
      'selectedCharacteristic','mixed','speciesIds','speciesNames',
      'selectedSize','selectedSpeciesTraits','selectedFlawSpeciesId',
      'mixedPhysical','selectedSpeciesSkillIds','selectedSpeciesTraitChoices']::text[]),
    ('abilities', ARRAY['strength','vitality','agility','acuity','intelligence','charisma']::text[]),
    ('defenseVals', ARRAY['might','fortitude','reflex','discernment','mentalFortitude','resolve']::text[]),
    ('defenseSkills', ARRAY['might','fortitude','reflex','discernment','mentalFortitude','resolve']::text[]),
    ('libraryTabVisibility', ARRAY['powers','techniques','inventory','feats',
      'proficiencies','notes']::text[]),
    ('librarySectionVisibility', ARRAY['stateFeats','weapons','shields','armor']::text[]),
    ('notesSectionVisibility', ARRAY['physical','appearance','backstory',
      'archetypeDesc','generalNotes','customNotes']::text[]),
    ('tempModifiers', ARRAY['speed','evasion','damageReduction','criticalRange',
      'terminal','abilities','defenses','skills','applyAbilityToResourceMaxima']::text[]),
    ('equipment', ARRAY['mainHand','offHand','armor','weapons','shields','items',
      'accessories','inventory']::text[]),
    ('health', ARRAY['current','max']::text[]),
    ('energy', ARRAY['current','max']::text[]),
    ('health_energy_points', ARRAY['health','energy']::text[]),
    ('baseAbilities', ARRAY['strength','vitality','agility','acuity','intelligence','charisma']::text[]),
    ('ancestryAbilities', ARRAY['strength','vitality','agility','acuity','intelligence','charisma']::text[])
  ) s(collection, allowed_keys) LOOP
    IF p_document ? v_shape.collection AND p_document->v_shape.collection <> 'null'::jsonb
       AND jsonb_typeof(p_document->v_shape.collection) <> 'object' THEN
      RAISE EXCEPTION 'Character % must be an object', v_shape.collection
        USING ERRCODE = '22023';
    END IF;
    SELECT e.key INTO v_bad FROM jsonb_each(
      CASE WHEN jsonb_typeof(p_document->v_shape.collection) = 'object'
        THEN p_document->v_shape.collection ELSE '{}'::jsonb END
    ) e WHERE NOT e.key = ANY(v_shape.allowed_keys) LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'Unmapped character %.%', v_shape.collection, v_bad
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  FOR v_shape IN SELECT * FROM (VALUES
    ('feats', ARRAY['id','name','description','currentUses','customName','note']::text[]),
    ('archetypeFeats', ARRAY['id','name','description','currentUses','customName','note']::text[]),
    ('powers', ARRAY['id','name','innate','selectedVariantId']::text[]),
    ('techniques', ARRAY['id','name']::text[]),
    ('skills', ARRAY['id','name','skill_val','prof','selectedBaseSkillId',
      'ability','baseSkill','category']::text[]),
    ('traits', ARRAY['id','name']::text[]),
    ('conditions', ARRAY['name','level','decaying','description']::text[]),
    ('namedNotes', ARRAY['id','name','content','hidden']::text[]),
    ('proficiencies', ARRAY['kind','id','refId','name','damageType',
      'op1Level','op2Level','op3Level','baseTP','op1TP','op2TP','op3TP','custom']::text[])
  ) s(collection, allowed_keys) LOOP
    SELECT e.key INTO v_bad
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_document->v_shape.collection) = 'array'
        THEN p_document->v_shape.collection ELSE '[]'::jsonb END
    ) item
    CROSS JOIN LATERAL jsonb_each(
      CASE WHEN jsonb_typeof(item.value) = 'object'
        THEN item.value ELSE '{}'::jsonb END
    ) e WHERE NOT e.key = ANY(v_shape.allowed_keys) LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'Unmapped character % entry key %', v_shape.collection, v_bad
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  SELECT e.key INTO v_bad FROM jsonb_each(
    CASE WHEN jsonb_typeof(p_document#>'{ancestry,mixedPhysical}') = 'object'
      THEN p_document#>'{ancestry,mixedPhysical}' ELSE '{}'::jsonb END
  ) e WHERE e.key <> ALL (ARRAY['aveHeight','aveWeight','adulthood','maxAge']) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Unmapped mixedPhysical key %', v_bad
    USING ERRCODE = '22023'; END IF;
  SELECT e.key INTO v_bad FROM jsonb_each(
    CASE WHEN jsonb_typeof(p_document#>'{tempModifiers,abilities}') = 'object'
      THEN p_document#>'{tempModifiers,abilities}' ELSE '{}'::jsonb END
  ) e WHERE e.key <> ALL (ARRAY['strength','vitality','agility','acuity',
      'intelligence','charisma']) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Unmapped temp ability %', v_bad
    USING ERRCODE = '22023'; END IF;
  SELECT e.key INTO v_bad FROM jsonb_each(
    CASE WHEN jsonb_typeof(p_document#>'{tempModifiers,defenses}') = 'object'
      THEN p_document#>'{tempModifiers,defenses}' ELSE '{}'::jsonb END
  ) e WHERE e.key <> ALL (ARRAY['might','fortitude','reflex','discernment',
      'mentalFortitude','resolve']) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Unmapped temp defense %', v_bad
    USING ERRCODE = '22023'; END IF;

  IF p_document ? 'notesSectionOrder'
     AND p_document->'notesSectionOrder' <> 'null'::jsonb
     AND jsonb_typeof(p_document->'notesSectionOrder') <> 'array' THEN
    RAISE EXCEPTION 'Character notesSectionOrder must be an array'
      USING ERRCODE = '22023';
  END IF;
  SELECT value #>> '{}' INTO v_bad
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_document->'notesSectionOrder') = 'array'
      THEN p_document->'notesSectionOrder' ELSE '[]'::jsonb END
  ) entry(value)
  WHERE jsonb_typeof(value) <> 'string'
     OR value #>> '{}' <> ALL (ARRAY[
       'physical','appearance','backstory','archetypeDesc','generalNotes','customNotes'
     ])
  LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Unmapped notes section order entry %', v_bad
    USING ERRCODE = '22023'; END IF;
END;
$$;

--
-- Name: assert_character_library_owner(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assert_character_library_owner() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE owner_id text;
BEGIN
  SELECT user_id INTO owner_id FROM public.characters WHERE id = NEW.character_id;
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Character not found' USING ERRCODE = '23503'; END IF;
  IF TG_TABLE_NAME = 'character_powers' THEN
    IF NEW.user_power_id IS NOT NULL AND NOT EXISTS
      (SELECT 1 FROM public.user_powers WHERE id = NEW.user_power_id AND user_id = owner_id)
    THEN RAISE EXCEPTION 'Power belongs to another user' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'character_techniques' THEN
    IF NEW.user_technique_id IS NOT NULL AND NOT EXISTS
      (SELECT 1 FROM public.user_techniques WHERE id = NEW.user_technique_id AND user_id = owner_id)
    THEN RAISE EXCEPTION 'Technique belongs to another user' USING ERRCODE = '23514'; END IF;
    IF NEW.user_empowered_id IS NOT NULL AND NOT EXISTS
      (SELECT 1 FROM public.user_empowered_techniques WHERE id = NEW.user_empowered_id AND user_id = owner_id)
    THEN RAISE EXCEPTION 'Empowered technique belongs to another user' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'character_inventory' THEN
    IF NEW.user_item_id IS NOT NULL AND NOT EXISTS
      (SELECT 1 FROM public.user_items WHERE id = NEW.user_item_id AND user_id = owner_id)
    THEN RAISE EXCEPTION 'Item belongs to another user' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'character_species' THEN
    IF NEW.user_species_id IS NOT NULL AND NOT EXISTS
      (SELECT 1 FROM public.user_species WHERE id = NEW.user_species_id AND user_id = owner_id)
    THEN RAISE EXCEPTION 'Species belongs to another user' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NEW;
END;
$$;

--
-- Name: auth_can_upload_profile_picture(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auth_can_upload_profile_picture() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.user_profiles up
    join public.role_policies rp on rp.role = up.role
    where up.id = (select auth.uid())::text
      and coalesce((rp.permissions ->> 'can_upload_profile_picture')::boolean, false)
  );
$$;

--
-- Name: collapse_codex_source_name(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.collapse_codex_source_name(raw text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT btrim(
    regexp_replace(
      coalesce(raw, ''),
      -- Same code points as CODEX_SOURCE_WHITESPACE_CODE_POINTS.
      -- Replace every run with one space, then btrim that space. That is
      -- trim-then-collapse for this set, including NBSP and line separators.
      -- btrim alone would remove only U+0020.
      '['
        || chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(32)
        || chr(160) || chr(5760)
        || chr(8192) || chr(8193) || chr(8194) || chr(8195) || chr(8196)
        || chr(8197) || chr(8198) || chr(8199) || chr(8200) || chr(8201) || chr(8202)
        || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288) || chr(65279)
        || ']+',
      ' ',
      'g'
    )
  );
$$;

--
-- Name: create_character_relational(text, jsonb, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_character_relational(p_character_id text, p_document jsonb, p_client_request_id uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'auth'
    AS $$
DECLARE
  v_owner_id text := auth.uid()::text;
  v_existing_id text;
  v_now timestamp without time zone := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_character_document_mapped(p_document);

  PERFORM public.lock_user_profile_for_writes(v_owner_id);

  IF p_client_request_id IS NOT NULL THEN
    SELECT id INTO v_existing_id FROM public.characters
    WHERE user_id = v_owner_id AND client_request_id = p_client_request_id;
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('status','replayed','id',v_existing_id);
    END IF;
  END IF;

  PERFORM public.assert_account_create_quota(v_owner_id, 'characters');

  INSERT INTO public.characters (
    id, user_id, created_at, updated_at, client_request_id,
    name, level, status, visibility
  ) VALUES (
    p_character_id, v_owner_id, v_now, v_now, p_client_request_id,
    coalesce(nullif(p_document->>'name',''),'Unnamed'),
    coalesce(nullif(p_document->>'level','')::integer,1),
    nullif(p_document->>'status',''),
    coalesce(nullif(p_document->>'visibility',''),'private')
  );

  PERFORM public.apply_character_relational_document(p_character_id, p_document, v_now);
  RETURN jsonb_build_object('status','created','id',p_character_id);
EXCEPTION WHEN unique_violation THEN
  IF p_client_request_id IS NOT NULL THEN
    SELECT id INTO v_existing_id FROM public.characters
    WHERE user_id = v_owner_id AND client_request_id = p_client_request_id;
  END IF;
  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object('status','replayed','id',v_existing_id);
  END IF;
  RAISE;
END;
$$;

--
-- Name: get_campaign_character_relational_document(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_campaign_character_relational_document(p_campaign_id text, p_character_owner_id text, p_character_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'auth'
    AS $$
DECLARE
  v_viewer_id text := auth.uid()::text;
  v_campaign public.campaigns%ROWTYPE;
  v_character public.characters%ROWTYPE;
  v_document jsonb;
  v_visibility text;
BEGIN
  IF v_viewer_id IS NULL THEN
    RETURN jsonb_build_object('status','unauthorized');
  END IF;

  SELECT * INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','campaign_not_found');
  END IF;

  IF v_campaign.owner_id IS DISTINCT FROM v_viewer_id THEN
    PERFORM 1
    FROM public.campaign_members
    WHERE campaign_id = p_campaign_id AND user_id = v_viewer_id
    FOR SHARE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('status','not_member');
    END IF;
  END IF;

  -- A stale roster entry must not expose a character after its owner leaves.
  -- The campaign owner is always a participant; every other owner needs a
  -- current membership row from the same locked campaign snapshot.
  IF v_campaign.owner_id IS DISTINCT FROM p_character_owner_id THEN
    PERFORM 1
    FROM public.campaign_members
    WHERE campaign_id = p_campaign_id AND user_id = p_character_owner_id
    FOR SHARE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('status','character_not_rostered');
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_campaign.characters) = 'array'
        THEN v_campaign.characters ELSE '[]'::jsonb END
    ) AS roster(entry)
    WHERE coalesce(entry->>'userId', entry->>'user_id') = p_character_owner_id
      AND coalesce(entry->>'characterId', entry->>'character_id') = p_character_id
  ) THEN
    RETURN jsonb_build_object('status','character_not_rostered');
  END IF;

  SELECT * INTO v_character
  FROM public.characters
  WHERE id = p_character_id AND user_id = p_character_owner_id
  FOR SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','character_not_found');
  END IF;

  v_visibility := coalesce(v_character.visibility, 'private');
  IF v_visibility = 'private'
     AND v_viewer_id IS DISTINCT FROM p_character_owner_id
     AND v_viewer_id IS DISTINCT FROM v_campaign.owner_id THEN
    RETURN jsonb_build_object('status','private');
  END IF;

  v_document := public.get_character_relational_document(p_character_id);
  IF v_document IS NULL THEN
    RETURN jsonb_build_object('status','character_not_found');
  END IF;

  RETURN jsonb_build_object('status','ok','character',v_document);
END;
$$;

--
-- Name: get_character_relational_document(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_character_relational_document(p_character_id text) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
SELECT jsonb_strip_nulls(jsonb_build_object(
  'id', c.id,
  'userId', c.user_id,
  'name', c.name,
  'level', c.level,
  'status', c.status,
  'visibility', c.visibility,
  'createdAt', c.created_at,
  'updatedAt', c.updated_at,
  'lastPlayedAt', c.last_played_at,
  'experience', c.experience,
  'portrait', c.portrait,
  'gender', c.gender,
  'description', c.description,
  'notes', c.notes,
  'backstory', c.backstory,
  'appearance', c.appearance,
  'archetypeDesc', c.archetype_desc,
  'age', c.age,
  'height', c.height,
  'weight', c.weight,
  'currency', c.currency,
  'healthPoints', c.health_points,
  'energyPoints', c.energy_points,
  'innateEnergy', c.innate_energy,
  'trainingPointsSpent', c.training_points_spent,
  'currentHealth', c.current_health,
  'currentEnergy', c.current_energy,
  'actionPoints', c.action_points,
  'stateUsesCurrent', c.state_uses_current,
  'unarmedProwess', c.unarmed_prowess,
  'speedBase', c.speed_base,
  'evasionBase', c.evasion_base,
  'pow_prof', c.pow_prof,
  'mart_prof', c.mart_prof,
  'pow_abil', c.pow_abil,
  'mart_abil', c.mart_abil,
  'archetypePathId', coalesce(c.archetype_path_id_snapshot,c.archetype_path_id),
  'archetype', CASE WHEN c.archetype_source_id IS NOT NULL
                         OR c.archetype_category IS NOT NULL
    THEN jsonb_strip_nulls(jsonb_build_object(
      'id', c.archetype_source_id, 'type', c.archetype_category)) END,
  'abilities', jsonb_strip_nulls(jsonb_build_object(
    'strength', c.ability_strength, 'vitality', c.ability_vitality,
    'agility', c.ability_agility, 'acuity', c.ability_acuity,
    'intelligence', c.ability_intelligence, 'charisma', c.ability_charisma)),
  'defenseVals', jsonb_strip_nulls(jsonb_build_object(
    'might', c.defense_might, 'fortitude', c.defense_fortitude,
    'reflex', c.defense_reflex, 'discernment', c.defense_discernment,
    'mentalFortitude', c.defense_mental_fortitude, 'resolve', c.defense_resolve)),
  'ancestry', CASE WHEN c.ancestry_id_snapshot IS NOT NULL
                         OR c.ancestry_name_snapshot IS NOT NULL
    THEN jsonb_strip_nulls(jsonb_build_object(
      'id', c.ancestry_id_snapshot,
      'name', c.ancestry_name_snapshot,
      'size', c.ancestry_size,
      'speed', c.ancestry_speed,
      'mixed', CASE WHEN c.ancestry_mixed THEN true END,
      'selectedSize', c.ancestry_selected_size,
      'selectedFlawSpeciesId', c.ancestry_flaw_species_source_id,
      'mixedPhysical', CASE WHEN num_nonnulls(c.ancestry_mixed_height,
        c.ancestry_mixed_weight,c.ancestry_mixed_adulthood,
        c.ancestry_mixed_max_age) > 0 THEN jsonb_strip_nulls(jsonb_build_object(
          'aveHeight',c.ancestry_mixed_height,
          'aveWeight',c.ancestry_mixed_weight,
          'adulthood',c.ancestry_mixed_adulthood,
          'maxAge',c.ancestry_mixed_max_age)) END,
      'speciesIds', CASE WHEN c.ancestry_mixed THEN
        (SELECT coalesce(jsonb_agg(s.source_id ORDER BY s.position),'[]'::jsonb)
         FROM public.character_species s WHERE s.character_id=c.id) END,
      'speciesNames', CASE WHEN c.ancestry_mixed THEN
        (SELECT coalesce(jsonb_agg(s.name_snapshot ORDER BY s.position),'[]'::jsonb)
         FROM public.character_species s WHERE s.character_id=c.id) END,
      'selectedTraits', (SELECT coalesce(jsonb_agg(t.source_id ORDER BY t.position),'[]'::jsonb)
        FROM public.character_traits t WHERE t.character_id=c.id
          AND t.selection_role='ancestry'),
      'selectedFlaw', (SELECT t.source_id FROM public.character_traits t
        WHERE t.character_id=c.id AND t.selection_role='flaw'
        ORDER BY t.position LIMIT 1),
      'selectedCharacteristic', (SELECT t.source_id FROM public.character_traits t
        WHERE t.character_id=c.id AND t.selection_role='characteristic'
        ORDER BY t.position LIMIT 1),
      'selectedSpeciesTraits', CASE WHEN c.ancestry_mixed THEN
        (SELECT coalesce(jsonb_agg(t.source_id ORDER BY t.species_position),'[]'::jsonb)
         FROM public.character_traits t WHERE t.character_id=c.id
           AND t.selection_role='species') END,
      'selectedSpeciesSkillIds', CASE WHEN c.ancestry_mixed THEN
        (SELECT coalesce(jsonb_agg(s.source_id ORDER BY s.species_selection_position),'[]'::jsonb)
         FROM public.character_skills s WHERE s.character_id=c.id
           AND s.species_selected) END,
      'selectedSpeciesTraitChoices',
        (SELECT jsonb_object_agg(t.option_parent_source_id,t.source_id)
         FROM public.character_traits t WHERE t.character_id=c.id
           AND t.selection_role='choice')
    )) END
) || jsonb_build_object(
  'feats', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',f.source_id,'name',f.name_snapshot,
      'description',f.description_snapshot,'currentUses',f.current_uses,
      'customName',f.custom_name,'note',f.note)) ORDER BY f.position),'[]'::jsonb)
    FROM public.character_feats f WHERE f.character_id=c.id AND f.feat_kind='character'),
  'archetypeFeats', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',f.source_id,'name',f.name_snapshot,
      'description',f.description_snapshot,'currentUses',f.current_uses,
      'customName',f.custom_name,'note',f.note)) ORDER BY f.position),'[]'::jsonb)
    FROM public.character_feats f WHERE f.character_id=c.id AND f.feat_kind='archetype'),
  'skills', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',s.source_id,'name',s.name_snapshot,'skill_val',s.skill_val,
      'prof',s.proficient,'ability',s.selected_ability,
      'selectedBaseSkillId',s.selected_base_skill_source_id,
      'category',s.category_snapshot,'baseSkill',s.base_skill_snapshot))
      ORDER BY s.position),'[]'::jsonb)
    FROM public.character_skills s WHERE s.character_id=c.id AND s.selection_present),
  'powers', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',p.source_id,'name',p.name_snapshot,'innate',p.innate,
      'selectedVariantId',p.selected_variant_id)) ORDER BY p.position),'[]'::jsonb)
    FROM public.character_powers p WHERE p.character_id=c.id),
  'techniques', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',t.source_id,'name',t.name_snapshot)) ORDER BY t.position),'[]'::jsonb)
    FROM public.character_techniques t WHERE t.character_id=c.id),
  'traits', (SELECT jsonb_agg(coalesce(t.name_snapshot,t.source_id) ORDER BY t.position)
    FROM public.character_traits t WHERE t.character_id=c.id AND t.selection_role='owned'),
  'traitUses', (SELECT jsonb_object_agg(t.name_snapshot,t.current_uses)
    FROM public.character_traits t WHERE t.character_id=c.id AND t.selection_role='uses'),
  'traitCustomizations', (SELECT jsonb_object_agg(t.source_id,
      jsonb_strip_nulls(jsonb_build_object('customName',t.custom_name,'note',t.note)))
    FROM public.character_traits t WHERE t.character_id=c.id
      AND t.selection_role='customization'),
  'conditions', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'name',x.name,'level',x.level,'decaying',x.decaying,
      'description',x.description)) ORDER BY x.position),'[]'::jsonb)
    FROM public.character_conditions x WHERE x.character_id=c.id),
  'namedNotes', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',n.note_id,'name',n.name,'content',n.content,
      'hidden',n.hidden)) ORDER BY n.position),'[]'::jsonb)
    FROM public.character_named_notes n WHERE n.character_id=c.id),
  'archetypeChoices', (SELECT jsonb_object_agg(a.milestone_level::text,a.choice)
    FROM public.character_archetype_choices a WHERE a.character_id=c.id),
  'proficiencies', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'kind',p.kind,'id',p.source_id,'refId',p.ref_id,'name',p.name,
      'damageType',p.damage_type,'op1Level',p.op_1_level,
      'op2Level',p.op_2_level,'op3Level',p.op_3_level,
      'baseTP',p.base_tp,'op1TP',p.op_1_tp,'op2TP',p.op_2_tp,
      'op3TP',p.op_3_tp,'custom',CASE WHEN p.custom THEN true END))
      ORDER BY p.position),'[]'::jsonb)
    FROM public.character_proficiencies p WHERE p.character_id=c.id),
  'equipment', jsonb_build_object(
    'mainHand', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot))
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.slot='mainHand' ORDER BY i.position LIMIT 1),
    'offHand', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot))
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.slot='offHand' ORDER BY i.position LIMIT 1),
    'weapons', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.category='weapon' AND i.slot IS NULL),
    'shields', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.category='shield' AND i.slot IS NULL),
    'armor', coalesce(
      (SELECT jsonb_strip_nulls(jsonb_build_object(
        'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
        'equipped',CASE WHEN i.equipped THEN true END,
        'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
        'type',i.custom_type,'description',i.custom_description,
        'cost',i.cost_snapshot))
       FROM public.character_inventory i WHERE i.character_id=c.id
         AND i.category='armor' AND i.slot='armor'
       ORDER BY i.position LIMIT 1),
      (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
        'equipped',CASE WHEN i.equipped THEN true END,
        'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
        'type',i.custom_type,'description',i.custom_description,
        'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
       FROM public.character_inventory i WHERE i.character_id=c.id
         AND i.category='armor' AND i.slot IS NULL)
    ),
    'items', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.category='equipment' AND i.slot IS NULL),
    'accessories', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'inventoryRowId',i.inventory_row_id,'id',i.source_id,'name',i.name_snapshot,
      'equipped',CASE WHEN i.equipped THEN true END,
      'quantity',CASE WHEN i.quantity<>1 THEN i.quantity END,
      'type',i.custom_type,'description',i.custom_description,
      'cost',i.cost_snapshot)) ORDER BY i.position),'[]'::jsonb)
      FROM public.character_inventory i WHERE i.character_id=c.id
        AND i.category='accessory' AND i.slot IS NULL)
  ),
  'baseAbilities', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'strength',a.strength,'vitality',a.vitality,'agility',a.agility,
      'acuity',a.acuity,'intelligence',a.intelligence,'charisma',a.charisma))
    FROM public.character_ability_components a WHERE a.character_id=c.id
      AND a.component_kind='base'),
  'ancestryAbilities', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'strength',a.strength,'vitality',a.vitality,'agility',a.agility,
      'acuity',a.acuity,'intelligence',a.intelligence,'charisma',a.charisma))
    FROM public.character_ability_components a WHERE a.character_id=c.id
      AND a.component_kind='ancestry'),
  'allies', (SELECT jsonb_agg(a.name ORDER BY a.position)
    FROM public.character_affiliations a WHERE a.character_id=c.id
      AND a.affiliation_kind='ally'),
  'organizations', (SELECT jsonb_agg(a.name ORDER BY a.position)
    FROM public.character_affiliations a WHERE a.character_id=c.id
      AND a.affiliation_kind='organization'),
  'speedDisplayUnit', c.speed_display_unit,
  'libraryTabVisibility', CASE WHEN num_nonnulls(
    c.library_powers_visible,c.library_techniques_visible,
    c.library_inventory_visible,c.library_feats_visible,
    c.library_proficiencies_visible,c.library_notes_visible) > 0
    THEN jsonb_strip_nulls(jsonb_build_object(
      'powers',c.library_powers_visible,
      'techniques',c.library_techniques_visible,
      'inventory',c.library_inventory_visible,
      'feats',c.library_feats_visible,
      'proficiencies',c.library_proficiencies_visible,
      'notes',c.library_notes_visible)) END,
  'librarySectionVisibility', (SELECT jsonb_object_agg(p.section_id,p.visible)
    FROM public.character_library_section_preferences p WHERE p.character_id=c.id),
  'notesSectionOrder', (SELECT jsonb_agg(p.section_id ORDER BY p.position)
    FROM public.character_note_section_preferences p
    WHERE p.character_id=c.id AND p.position IS NOT NULL),
  'notesSectionVisibility', (SELECT jsonb_object_agg(p.section_id,p.visible)
    FROM public.character_note_section_preferences p
    WHERE p.character_id=c.id AND p.visible IS NOT NULL),
  'tempModifiers', (SELECT jsonb_strip_nulls(jsonb_build_object(
      'speed',t.speed,'evasion',t.evasion,
      'damageReduction',t.damage_reduction,
      'criticalRange',t.critical_range,'terminal',t.terminal,
      'applyAbilityToResourceMaxima',t.apply_ability_to_resource_maxima,
      'abilities',CASE WHEN num_nonnulls(t.ability_strength,t.ability_vitality,
        t.ability_agility,t.ability_acuity,t.ability_intelligence,
        t.ability_charisma)>0 THEN jsonb_strip_nulls(jsonb_build_object(
          'strength',t.ability_strength,'vitality',t.ability_vitality,
          'agility',t.ability_agility,'acuity',t.ability_acuity,
          'intelligence',t.ability_intelligence,'charisma',t.ability_charisma)) END,
      'defenses',CASE WHEN num_nonnulls(t.defense_might,t.defense_fortitude,
        t.defense_reflex,t.defense_discernment,t.defense_mental_fortitude,
        t.defense_resolve)>0 THEN jsonb_strip_nulls(jsonb_build_object(
          'might',t.defense_might,'fortitude',t.defense_fortitude,
          'reflex',t.defense_reflex,'discernment',t.defense_discernment,
          'mentalFortitude',t.defense_mental_fortitude,
          'resolve',t.defense_resolve)) END,
      'skills',(SELECT jsonb_object_agg(coalesce(s.source_id,s.name_snapshot),s.temp_delta)
        FROM public.character_skills s WHERE s.character_id=c.id
          AND s.temp_delta IS NOT NULL)
    )) FROM public.character_temp_modifiers t WHERE t.character_id=c.id)
))
FROM public.characters c WHERE c.id = p_character_id;
$$;

--
-- Name: insert_character_inventory_item(text, text, text, integer, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.insert_character_inventory_item(p_character_id text, p_owner_id text, p_category text, p_position integer, p_item jsonb, p_slot text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_source_id text;
  v_name text;
  v_source_kind text;
  v_reference_id text;
BEGIN
  IF jsonb_typeof(p_item) NOT IN ('object','string') THEN
    RAISE EXCEPTION 'Malformed character inventory item at %/%', p_category, p_position
      USING ERRCODE = '22023';
  END IF;
  IF p_item ? 'properties' AND p_item->'properties' <> '[]'::jsonb THEN
    RAISE EXCEPTION 'Non-empty inventory properties need a typed destination'
      USING ERRCODE = '22023';
  END IF;
  v_source_id := nullif(p_item->>'id','');
  v_name := coalesce(nullif(p_item->>'name',''),
    CASE WHEN jsonb_typeof(p_item) = 'string' THEN p_item #>> '{}' END);
  IF v_source_id LIKE 'custom-%' THEN
    v_source_kind := 'custom';
    v_reference_id := NULL;
  ELSE
    SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
    FROM public.resolve_character_reference('item', v_source_id, v_name, p_owner_id);
  END IF;

  INSERT INTO public.character_inventory (
    character_id, inventory_row_id, category, position, source_kind, source_id, name_snapshot,
    slot, official_item_id, user_item_id, codex_equipment_id, quantity,
    equipped, custom_type, custom_description, cost_snapshot
  ) VALUES (
    p_character_id, coalesce(nullif(p_item->>'inventoryRowId','')::uuid, gen_random_uuid()),
    p_category, p_position, v_source_kind, v_source_id, v_name,
    p_slot,
    CASE WHEN v_source_kind = 'official' THEN v_reference_id END,
    CASE WHEN v_source_kind = 'user' THEN v_reference_id END,
    CASE WHEN v_source_kind = 'codex' THEN v_reference_id END,
    coalesce(nullif(p_item->>'quantity','')::integer, 1),
    coalesce(nullif(p_item->>'equipped','')::boolean, false),
    p_item->>'type', p_item->>'description',
    nullif(p_item->>'cost','')::numeric
  );
END;
$$;

--
-- Name: insert_character_trait_selection(text, integer, text, text, text, smallint, text, integer, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.insert_character_trait_selection(p_character_id text, p_position integer, p_role text, p_source_id text, p_name text DEFAULT NULL::text, p_species_position smallint DEFAULT NULL::smallint, p_parent_source_id text DEFAULT NULL::text, p_current_uses integer DEFAULT NULL::integer, p_custom_name text DEFAULT NULL::text, p_note text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_trait_id text;
  v_name text;
  v_matches integer;
BEGIN
  IF p_source_id IS NOT NULL THEN
    SELECT id, name INTO v_trait_id, v_name
    FROM public.codex_traits WHERE id = p_source_id;
  ELSIF p_name IS NOT NULL THEN
    SELECT count(*)::integer, min(id), min(name)
    INTO v_matches, v_trait_id, v_name
    FROM public.codex_traits WHERE lower(name) = lower(p_name);
    IF v_matches <> 1 THEN v_trait_id := NULL; END IF;
  END IF;
  INSERT INTO public.character_traits (
    character_id, position, selection_role, species_position, trait_id,
    source_id, name_snapshot, option_parent_trait_id,
    option_parent_source_id, current_uses, custom_name, note
  ) VALUES (
    p_character_id, p_position, p_role, p_species_position, v_trait_id,
    p_source_id, coalesce(p_name,v_name),
    (SELECT id FROM public.codex_traits WHERE id = p_parent_source_id),
    p_parent_source_id, p_current_uses, p_custom_name, p_note
  );
END;
$$;

--
-- Name: insert_table_row_from_jsonb_keys(regclass, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.insert_table_row_from_jsonb_keys(p_target regclass, p_row jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_cols text[] := '{}';
  v_selects text[] := '{}';
  v_col record;
  v_sql text;
BEGIN
  IF jsonb_typeof(p_row) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Row payload must be a JSON object' USING ERRCODE = '22023';
  END IF;

  FOR v_col IN
    SELECT a.attname AS column_name
    FROM pg_attribute a
    WHERE a.attrelid = p_target
      AND a.attnum > 0
      AND NOT a.attisdropped
  LOOP
    IF p_row ? v_col.column_name THEN
      v_cols := array_append(v_cols, quote_ident(v_col.column_name));
      v_selects := array_append(
        v_selects,
        format('(_src.v_populated).%I', v_col.column_name)
      );
    END IF;
  END LOOP;

  IF coalesce(array_length(v_cols, 1), 0) < 1 THEN
    RAISE EXCEPTION 'Row payload has no insertable columns' USING ERRCODE = '22023';
  END IF;

  v_sql := format(
    'INSERT INTO %s (%s) SELECT %s FROM (SELECT jsonb_populate_record(null::%s, $1) AS v_populated) AS _src',
    p_target,
    array_to_string(v_cols, ', '),
    array_to_string(v_selects, ', '),
    p_target
  );
  EXECUTE v_sql USING p_row;
END;
$_$;

--
-- Name: insert_user_library_row_with_quota(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.insert_user_library_row_with_quota(p_library_kind text, p_row jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'auth'
    AS $$
DECLARE
  v_owner_id text := auth.uid()::text;
  v_row_user_id text := coalesce(nullif(p_row->>'user_id',''), nullif(p_row->>'userId',''));
  v_id text := coalesce(nullif(p_row->>'id',''), nullif(p_row->>'docId',''));
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF v_row_user_id IS DISTINCT FROM v_owner_id THEN
    RAISE EXCEPTION 'Row user_id must match caller' USING ERRCODE = '42501';
  END IF;
  IF nullif(v_id,'') IS NULL THEN
    RAISE EXCEPTION 'Row id is required' USING ERRCODE = '22023';
  END IF;

  PERFORM public.lock_user_profile_for_writes(v_owner_id);

  CASE p_library_kind
    WHEN 'powers' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_powers');
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_powers'::regclass, p_row);
    WHEN 'techniques' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_techniques');
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_techniques'::regclass, p_row);
    WHEN 'empowered-techniques' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_techniques');
      PERFORM public.insert_table_row_from_jsonb_keys(
        'public.user_empowered_techniques'::regclass, p_row
      );
    WHEN 'items' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_armaments');
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_items'::regclass, p_row);
    WHEN 'creatures' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_creatures');
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_creatures'::regclass, p_row);
    WHEN 'species' THEN
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_species'::regclass, p_row);
    ELSE
      RAISE EXCEPTION 'Unknown library kind %', p_library_kind USING ERRCODE = '22023';
  END CASE;

  RETURN jsonb_build_object('id', v_id);
END;
$$;

--
-- Name: inventory_patch_bucket_category(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_patch_bucket_category(p_bucket text, OUT p_category text, OUT p_slot text) RETURNS record
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT
    CASE p_bucket
      WHEN 'weapons' THEN 'weapon'
      WHEN 'shields' THEN 'shield'
      WHEN 'armor' THEN 'armor'
      WHEN 'items' THEN 'equipment'
      WHEN 'accessories' THEN 'accessory'
      WHEN 'mainHand' THEN NULL
      WHEN 'offHand' THEN NULL
      ELSE NULL
    END,
    CASE
      WHEN p_bucket IN ('mainHand', 'offHand') THEN p_bucket
      ELSE NULL
    END;
$$;

--
-- Name: inventory_patch_field_clear(jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_patch_field_clear(p_item jsonb, p_key text, OUT p_clear boolean, OUT p_value text) RETURNS record
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT
    (p_item ? p_key AND (p_item->p_key = 'null'::jsonb OR p_item->>p_key = '')),
    CASE
      WHEN NOT (p_item ? p_key) THEN NULL
      WHEN p_item->p_key = 'null'::jsonb OR p_item->>p_key = '' THEN NULL
      ELSE p_item->>p_key
    END;
$$;

--
-- Name: character_inventory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_inventory (
    character_id text NOT NULL,
    category text NOT NULL,
    "position" integer NOT NULL,
    source_kind text NOT NULL,
    source_id text,
    name_snapshot text,
    slot text,
    official_item_id text,
    user_item_id text,
    codex_equipment_id text,
    quantity integer DEFAULT 1 NOT NULL,
    equipped boolean DEFAULT false NOT NULL,
    custom_type text,
    custom_description text,
    cost_snapshot numeric,
    inventory_row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT character_inventory_category_check CHECK ((category = ANY (ARRAY['weapon'::text, 'shield'::text, 'armor'::text, 'equipment'::text, 'accessory'::text]))),
    CONSTRAINT character_inventory_check CHECK ((num_nonnulls(official_item_id, user_item_id, codex_equipment_id) <= 1)),
    CONSTRAINT character_inventory_position_check CHECK (("position" > 0)),
    CONSTRAINT character_inventory_quantity_check CHECK ((quantity >= 0)),
    CONSTRAINT character_inventory_source_kind_check CHECK ((source_kind = ANY (ARRAY['official'::text, 'user'::text, 'codex'::text, 'custom'::text, 'unresolved'::text])))
);

--
-- Name: inventory_row_cas_snapshot(public.character_inventory); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_row_cas_snapshot(p_row public.character_inventory) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT jsonb_build_object(
    'quantity', p_row.quantity,
    'equipped', p_row.equipped,
    'name', coalesce(p_row.name_snapshot, ''),
    'type', coalesce(p_row.custom_type, ''),
    'description', coalesce(p_row.custom_description, ''),
    'cost', p_row.cost_snapshot
  );
$$;

--
-- Name: join_campaign_character_relational(text, text, text, jsonb, text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.join_campaign_character_relational(p_actor_id text, p_invite_code text, p_character_id text, p_roster_entry jsonb, p_expected_updated_at text, p_max_campaign_characters integer, p_max_players_per_campaign integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_campaign public.campaigns%ROWTYPE;
  v_character public.characters%ROWTYPE;
  v_roster jsonb;
  v_entry jsonb;
  v_document jsonb;
  v_now timestamp without time zone;
  v_non_owner_members integer;
  v_already_member boolean;
  v_visibility_updated boolean := false;
BEGIN
  IF nullif(p_actor_id,'') IS NULL OR nullif(p_invite_code,'') IS NULL
     OR nullif(p_character_id,'') IS NULL
     OR jsonb_typeof(p_roster_entry) IS DISTINCT FROM 'object'
     OR p_max_campaign_characters < 1 OR p_max_players_per_campaign < 0 THEN
    RAISE EXCEPTION 'Invalid campaign join input' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_campaign
  FROM public.campaigns
  WHERE invite_code = p_invite_code
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','campaign_not_found');
  END IF;

  SELECT * INTO v_character
  FROM public.characters
  WHERE id = p_character_id AND user_id = p_actor_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','character_not_found');
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND v_character.updated_at IS DISTINCT FROM
       (p_expected_updated_at::timestamptz AT TIME ZONE 'UTC') THEN
    RETURN jsonb_build_object('status','conflict');
  END IF;

  v_roster := CASE WHEN jsonb_typeof(v_campaign.characters) = 'array'
    THEN v_campaign.characters ELSE '[]'::jsonb END;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_roster) AS roster(entry)
    WHERE coalesce(entry->>'userId', entry->>'user_id') = p_actor_id
      AND coalesce(entry->>'characterId', entry->>'character_id') = p_character_id
  ) THEN
    RETURN jsonb_build_object('status','already_in_campaign');
  END IF;
  IF jsonb_array_length(v_roster) >= p_max_campaign_characters THEN
    RETURN jsonb_build_object('status','campaign_full');
  END IF;

  IF p_actor_id IS DISTINCT FROM v_campaign.owner_id
     AND EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_roster) AS roster(entry)
       WHERE coalesce(entry->>'userId', entry->>'user_id') = p_actor_id
     ) THEN
    RETURN jsonb_build_object('status','character_limit');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.campaign_members
    WHERE campaign_id = v_campaign.id AND user_id = p_actor_id
  ) INTO v_already_member;

  SELECT count(*) INTO v_non_owner_members
  FROM (
    SELECT user_id
    FROM public.campaign_members
    WHERE campaign_id = v_campaign.id
    UNION
    SELECT coalesce(entry->>'userId', entry->>'user_id')
    FROM jsonb_array_elements(v_roster) AS roster(entry)
  ) AS members(user_id)
  WHERE user_id IS NOT NULL AND user_id <> v_campaign.owner_id;

  IF p_actor_id IS DISTINCT FROM v_campaign.owner_id
     AND NOT v_already_member
     AND v_non_owner_members >= p_max_players_per_campaign THEN
    RETURN jsonb_build_object('status','player_limit');
  END IF;

  v_entry := p_roster_entry || jsonb_build_object(
    'userId', p_actor_id,
    'characterId', p_character_id
  );
  INSERT INTO public.campaign_members (campaign_id, user_id)
  VALUES (v_campaign.id, p_actor_id)
  ON CONFLICT (campaign_id, user_id) DO NOTHING;
  UPDATE public.campaigns
  SET characters = v_roster || jsonb_build_array(v_entry)
  WHERE id = v_campaign.id;

  IF coalesce(v_character.visibility,'private') NOT IN ('campaign','public') THEN
    v_document := public.get_character_relational_document(p_character_id);
    v_document := jsonb_set(v_document, '{visibility}', '"campaign"'::jsonb, true);
    v_now := greatest(
      clock_timestamp() AT TIME ZONE 'UTC',
      coalesce(v_character.updated_at, clock_timestamp() AT TIME ZONE 'UTC')
        + interval '1 millisecond'
    )::timestamp(3);
    PERFORM public.apply_character_relational_document(p_character_id, v_document, v_now);
    v_visibility_updated := true;
  END IF;

  RETURN jsonb_build_object(
    'status','updated',
    'campaignId',v_campaign.id,
    'visibilityUpdated',v_visibility_updated
  );
END;
$$;

--
-- Name: lock_user_profile_for_writes(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lock_user_profile_for_writes(p_user_id text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF nullif(p_user_id, '') IS NULL THEN
    RAISE EXCEPTION 'User id is required' USING ERRCODE = '22023';
  END IF;
  PERFORM id
  FROM public.user_profiles
  WHERE id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

--
-- Name: map_feat_tag_phase1(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.map_feat_tag_phase1(raw text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
DECLARE
  tag text := TRIM(raw);
BEGIN
  IF tag = '' THEN
    RETURN NULL;
  END IF;

  RETURN CASE tag
    WHEN 'State' THEN NULL
    WHEN 'Defensive' THEN NULL
    WHEN 'Combat' THEN NULL
    WHEN 'Buff' THEN NULL
    WHEN 'Debuff' THEN NULL
    WHEN 'Situational' THEN NULL
    WHEN 'Aggressive' THEN NULL
    WHEN 'Energy' THEN NULL
    WHEN 'Damage' THEN NULL
    WHEN 'Defense' THEN NULL
    WHEN 'Attack' THEN NULL
    WHEN 'Control' THEN NULL
    WHEN 'Re-Roll' THEN 'Re-roll'
    WHEN 'Reroll' THEN 'Re-roll'
    WHEN 'skill' THEN 'Skill'
    WHEN 'Movie Action' THEN 'Move Action'
    WHEN 'Crafting' THEN 'Craft'
    WHEN 'Brew' THEN 'Craft'
    WHEN 'Brews' THEN 'Craft'
    WHEN 'Grappling' THEN 'Grapple'
    WHEN 'Stunned' THEN 'Stun'
    WHEN 'Frightened' THEN 'Frighten'
    WHEN 'Innate Power' THEN 'Innate'
    WHEN 'Attack Roll Increase' THEN 'Attack Bonus'
    WHEN 'Attack/Potency Increase' THEN 'Attack Bonus'
    WHEN 'Attack Increase' THEN 'Attack Bonus'
    WHEN 'Defense Bonus' THEN 'Defense Increase'
    WHEN 'Damage Bonus' THEN 'Damage Increase'
    WHEN 'Potency Increase' THEN 'Potency Bonus'
    WHEN 'Powered Martial' THEN 'Hybrid'
    WHEN 'Empowered Martial' THEN 'Hybrid'
    WHEN 'Extra Attack' THEN 'Multi-Attack'
    WHEN 'Melee Attack' THEN 'Melee'
    WHEN 'Ranged Attack' THEN 'Ranged'
    WHEN 'Weapon Attack' THEN 'Weapon'
    WHEN 'Sense' THEN 'Perception'
    WHEN 'Senses' THEN 'Perception'
    WHEN 'Perceive' THEN 'Perception'
    WHEN 'Detect' THEN 'Perception'
    WHEN 'Hide' THEN 'Stealth'
    WHEN 'Obscurement' THEN 'Obscured'
    WHEN 'Element' THEN 'Elemental Damage'
    WHEN 'Charisma Bonus' THEN 'Ability Bonus'
    WHEN 'Strength Bonus' THEN 'Ability Bonus'
    WHEN 'Might Bonus' THEN 'Ability Bonus'
    WHEN 'Acuity Bonus' THEN 'Ability Bonus'
    WHEN 'Vitality Bonus' THEN 'Ability Bonus'
    WHEN 'Agility' THEN 'Ability Bonus'
    WHEN 'Strength' THEN 'Ability Bonus'
    WHEN 'Charisma Skill' THEN 'Skill Bonus'
    WHEN 'Intelligence Skill' THEN 'Skill Bonus'
    WHEN 'Strength Skill' THEN 'Skill Bonus'
    WHEN 'Mental Skill' THEN 'Skill Bonus'
    WHEN 'Skill Check' THEN 'Skill Roll'
  ELSE tag
  END;
END;
$$;

--
-- Name: map_feat_tag_phase2(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.map_feat_tag_phase2(raw text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
DECLARE
  tag text := map_feat_tag_phase1(raw);
BEGIN
  IF tag IS NULL THEN RETURN NULL; END IF;
  RETURN CASE tag
    WHEN 'Critical' THEN 'Critical Hit'
    WHEN 'Major Critical Hit' THEN 'Critical Hit'
    WHEN 'Critical Range Reduction' THEN 'Critical Range'
    WHEN 'Bludgeoning Damage' THEN 'Physical Damage'
    WHEN 'Piercing Damage' THEN 'Physical Damage'
    WHEN 'Slashing Damage' THEN 'Physical Damage'
    WHEN 'Fire Damage' THEN 'Elemental Damage'
    WHEN 'Recovery Time' THEN 'Recovery'
    WHEN 'Full Recovery' THEN 'Recovery'
    WHEN 'Partial Recovery' THEN 'Recovery'
    WHEN 'Convince' THEN 'Social'
    WHEN 'Negotiate' THEN 'Social'
    WHEN 'Skill' THEN 'Skill Bonus'
    WHEN 'Familiar' THEN 'Companion'
    WHEN 'Free Summon' THEN 'Summon'
    WHEN 'Support' THEN NULL
    WHEN 'Reliability' THEN NULL
    WHEN 'Versatile' THEN NULL
  ELSE tag
  END;
END;
$$;

--
-- Name: map_feat_tag_phase3(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.map_feat_tag_phase3(raw text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
    AS $$
DECLARE
  tag text := map_feat_tag_phase2(raw);
BEGIN
  IF tag IS NULL THEN RETURN NULL; END IF;
  RETURN CASE tag
    WHEN 'Attack Roll' THEN 'Attack Bonus'
    WHEN 'Attack Roll Decrease' THEN 'Attack Debuff'
    WHEN 'Attack Penalty' THEN 'Attack Debuff'
    WHEN 'Martial Bonus Increase' THEN 'Martial Bonus'
    WHEN 'Line Attack' THEN 'Area of Effect'
    WHEN 'Intimidate' THEN 'Intimidation'
    WHEN 'Taunt' THEN 'Intimidation'
    WHEN 'Deception' THEN 'Deceive'
    WHEN 'Audience' THEN 'Social'
    WHEN 'Performance' THEN 'Act'
    WHEN 'Mimicry' THEN 'Deceive'
    WHEN 'Hidden Message' THEN 'Deceive'
    WHEN 'Speed' THEN 'Speed Increase'
    WHEN 'Speed Reduction' THEN 'Slow'
    WHEN 'Melee Range Increase' THEN 'Range Increase'
    WHEN 'Terminal Range' THEN 'Terminal'
    WHEN 'Terminal Increase' THEN 'Terminal'
    WHEN 'Swim' THEN 'Movement'
    WHEN 'Jump' THEN 'Movement'
    WHEN 'Evasion Debuff' THEN 'Evasion Decrease'
    WHEN 'Mental Defense' THEN 'Defense Increase'
    WHEN 'Psychic Damage Resistance' THEN 'Damage Resistance'
    WHEN 'Resistance Reduction' THEN 'Damage Reduction'
    WHEN 'Attack Avoidance' THEN 'Dodge'
    WHEN 'Damage Avoidance' THEN 'Dodge'
    WHEN 'Defense Debuff' THEN 'Defense Reduction'
    WHEN 'Feat Uses' THEN 'Feat Use'
    WHEN 'Feat Acquisition' THEN 'Feat Bonus'
    WHEN 'Training Point Cost' THEN 'Training Points'
    WHEN 'Power Use' THEN 'Power'
    WHEN 'Power Acquisition' THEN 'Power'
    WHEN 'Power Part Modification' THEN 'Power'
    WHEN 'Power Improvisation' THEN 'Power'
    WHEN 'Cast Time' THEN 'Energy Cost'
    WHEN 'Weapon Properties' THEN 'Weapon Property'
    WHEN 'Add Weapon' THEN 'Weapon'
    WHEN 'Unarmed' THEN 'Unarmed Prowess'
    WHEN 'Ammunition' THEN 'Ranged Weapon'
    WHEN 'Monk Weapon' THEN 'Weapon'
    WHEN 'Two-Handed' THEN 'Weapon Property'
    WHEN 'Armor Properties' THEN 'Armor'
    WHEN 'Armor Penetration' THEN 'Armor'
    WHEN 'Unseen' THEN 'Hidden'
    WHEN 'Beast Sense' THEN 'Perception'
    WHEN 'Darkvision' THEN 'Perception'
    WHEN 'Hearing' THEN 'Perception'
    WHEN 'Divine Sense' THEN 'Perception'
    WHEN 'Shadow' THEN 'Darkness'
    WHEN 'Recall History' THEN 'Recall'
    WHEN 'Information Gathering' THEN 'Search'
    WHEN 'Learn' THEN 'Knowledge'
    WHEN 'Commune with Nature' THEN 'Survival'
    WHEN 'Navigate' THEN 'Survival'
    WHEN 'Rest' THEN 'Recovery'
    WHEN 'Downtime' THEN 'Recovery'
    WHEN 'Dazed' THEN 'Stun'
    WHEN 'Stagger' THEN 'Stun'
    WHEN 'Immobile' THEN 'Slow'
    WHEN 'Blind' THEN 'Blinded'
    WHEN 'Arcane' THEN 'Magic Damage'
    WHEN 'Ability Cap' THEN 'Ability Bonus'
    WHEN 'Skill Cap' THEN 'Skill Bonus'
    WHEN 'Stat Bonus' THEN 'Ability Bonus'
    WHEN 'Ability Roll' THEN 'Skill Roll'
    WHEN 'Skill Points' THEN 'Skill Bonus'
    WHEN 'Overcome Rolls' THEN 'Skill Roll'
    WHEN 'Attacked Triggered' THEN 'Reaction'
    WHEN 'Attacking Triggered' THEN 'Reaction'
    WHEN 'Basic Action Reaction' THEN 'Basic Action'
    WHEN 'Combat Start' THEN 'First Strike'
    WHEN 'Moving Target' THEN 'Attack Debuff'
    WHEN 'Stationary Target' THEN 'Attack Bonus'
    WHEN 'Repair' THEN 'Craft'
    WHEN 'Tinker' THEN 'Craft'
    WHEN 'Consumable' THEN 'Craft'
    WHEN 'Harvest' THEN 'Craft'
    WHEN 'Cooking' THEN 'Craft'
    WHEN 'Speak with Animals' THEN 'Beastcraft'
    WHEN 'Bond' THEN 'Companion'
    WHEN 'Automaton' THEN 'Companion'
    WHEN 'Astral Form' THEN 'Shapeshift'
    WHEN 'Astral Sight' THEN 'Perception'
    WHEN 'Incorporeal' THEN 'Shapeshift'
    WHEN 'Size Change' THEN 'Shapeshift'
    WHEN 'Size Increase' THEN 'Shapeshift'
    WHEN 'Water Breathing' THEN 'Survival'
    WHEN 'Telekinesis' THEN 'Power'
    WHEN 'Help' THEN 'Ally'
    WHEN 'Solo' THEN 'Ability Bonus'
    WHEN 'Luck' THEN 'Re-roll'
    WHEN 'Environment' THEN 'Survival'
    WHEN 'Code' THEN NULL
    WHEN 'Currency' THEN NULL
    WHEN 'Device' THEN NULL
    WHEN 'Carry' THEN 'Athletics'
    WHEN 'Lifting' THEN 'Athletics'
    WHEN 'Wall' THEN 'Movement'
    WHEN 'Water' THEN 'Movement'
    WHEN 'Light' THEN 'Light Damage'
    WHEN 'Dance' THEN 'Act'
    WHEN 'Rite' THEN 'Innate'
    WHEN 'Riddle' THEN 'Social'
    WHEN 'Pickpocket' THEN 'Sleight of Hand'
    WHEN 'Apply Condition' THEN NULL
    WHEN 'Add Element' THEN 'Elemental Damage'
    WHEN 'Change Damage Type' THEN 'Elemental Damage'
    WHEN 'Heroic Determination' THEN 'Inspiration'
    WHEN 'Resilience' THEN 'Defense Increase'
    WHEN 'Initiative Increase' THEN 'Speed Increase'
    WHEN 'Energy Drain' THEN 'Energy Cost'
    WHEN 'Energy Share' THEN 'Energy Cost'
    WHEN 'Critical Multiplier' THEN 'Critical Hit'
    WHEN 'Action Point Gain' THEN 'Action Point'
    WHEN 'Surprise Immunity' THEN 'Frighten Immunity'
    WHEN 'Surprised' THEN 'Frighten'
    WHEN 'Timeless' THEN 'Duration Increase'
    WHEN 'Triage' THEN 'Heal'
    WHEN 'Medicine' THEN 'Heal'
    WHEN 'Resurrection' THEN 'Heal'
    WHEN 'Ingest' THEN 'Craft'
  ELSE tag
  END;
END;
$$;

--
-- Name: normalize_feat_tags(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.normalize_feat_tags(tag_string text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT CASE
    WHEN mapped IS NULL OR mapped = '' THEN NULL
    ELSE mapped || ','
  END
  FROM (
    SELECT string_agg(DISTINCT t, ',' ORDER BY t) AS mapped
    FROM (
      SELECT map_feat_tag_phase3(unnest(string_to_array(COALESCE(tag_string, ''), ','))) AS t
    ) sub
    WHERE t IS NOT NULL AND t <> ''
  ) agg;
$$;

--
-- Name: patch_character_relational(text, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.patch_character_relational(p_character_id text, p_patch jsonb, p_expected_updated_at text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'auth'
    AS $$
DECLARE
  v_owner_id text := auth.uid()::text;
  v_row public.characters%ROWTYPE;
  v_document jsonb;
  v_entry record;
  v_now timestamp without time zone;
  v_inventory_patch jsonb;
  v_skip_sync text;
  v_patch_body jsonb;
  v_legacy_equipment_rejected boolean := false;
  v_inventory_result jsonb;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Character patch must be an object' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.characters
  WHERE id = p_character_id AND user_id = v_owner_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','not_found');
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND v_row.updated_at IS DISTINCT FROM
       (p_expected_updated_at::timestamptz AT TIME ZONE 'UTC') THEN
    RETURN jsonb_build_object(
      'status','conflict','updatedAt',to_jsonb(v_row.updated_at)
    );
  END IF;

  v_patch_body := p_patch;
  IF v_patch_body ? 'equipment' THEN
    v_legacy_equipment_rejected := true;
    v_patch_body := v_patch_body - 'equipment';
  END IF;

  v_inventory_patch := v_patch_body->'inventoryPatch';
  IF v_inventory_patch IS NOT NULL AND v_inventory_patch <> 'null'::jsonb THEN
    BEGIN
      v_inventory_result := public.apply_character_inventory_patch(
        p_character_id, v_owner_id, v_inventory_patch);
    EXCEPTION
      WHEN SQLSTATE '40001' THEN
        RETURN jsonb_build_object(
          'status','conflict','code','inventory_cas_conflict',
          'updatedAt',to_jsonb(v_row.updated_at)
        );
    END;
  END IF;

  v_document := public.get_character_relational_document(p_character_id);
  FOR v_entry IN SELECT key, value FROM jsonb_each(v_patch_body) LOOP
    IF v_entry.key IN ('id','userId','createdAt','updatedAt','lastPlayedAt','inventoryPatch') THEN
      CONTINUE;
    ELSIF v_entry.value = 'null'::jsonb THEN
      v_document := v_document - v_entry.key;
    ELSE
      v_document := jsonb_set(v_document, ARRAY[v_entry.key], v_entry.value, true);
    END IF;
  END LOOP;

  v_now := greatest(
    clock_timestamp() AT TIME ZONE 'UTC',
    coalesce(v_row.updated_at, clock_timestamp() AT TIME ZONE 'UTC')
      + interval '1 millisecond'
  )::timestamp(3);

  v_skip_sync := current_setting('app.skip_inventory_full_sync', true);
  PERFORM set_config('app.skip_inventory_full_sync','on',true);
  PERFORM public.apply_character_relational_document(p_character_id, v_document, v_now);
  PERFORM set_config('app.skip_inventory_full_sync',coalesce(v_skip_sync,''),true);

  IF v_legacy_equipment_rejected THEN
    RETURN jsonb_build_object(
      'status','conflict',
      'code','legacy_equipment_rejected',
      'updatedAt',to_jsonb(v_now),
      'inventoryPatchResult',coalesce(v_inventory_result, 'null'::jsonb)
    );
  END IF;

  RETURN jsonb_build_object(
    'status','updated',
    'updatedAt',to_jsonb(v_now),
    'inventoryPatchResult',coalesce(v_inventory_result, 'null'::jsonb)
  );
END;
$$;

--
-- Name: prevent_client_profile_field_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_client_profile_field_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.username is not null
      or new.username_display is not null
      or new.photo_url is not null
      or new.last_username_change is not null
      or new.email is not null
    then
      raise exception 'Profile fields must be set by the server'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.username is distinct from old.username
    or new.username_display is distinct from old.username_display
    or new.photo_url is distinct from old.photo_url
    or new.last_username_change is distinct from old.last_username_change
    or new.email is distinct from old.email
    or new.id is distinct from old.id
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Profile fields must be set by the server'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

--
-- Name: prevent_unauthorized_role_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_unauthorized_role_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if tg_op = 'INSERT' then
      new.role := 'new_player';
    elsif new.role is distinct from old.role then
      raise exception 'Changing user role is not permitted' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

--
-- Name: provision_character_relational(text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.provision_character_relational(p_character_id text, p_owner_id text, p_document jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_row public.characters%ROWTYPE;
  v_now timestamp without time zone := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  IF nullif(p_owner_id,'') IS NULL THEN
    RAISE EXCEPTION 'Owner id is required' USING ERRCODE = '22023';
  END IF;
  PERFORM public.assert_character_document_mapped(p_document);
  SELECT * INTO v_row FROM public.characters WHERE id = p_character_id FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.characters (
      id, user_id, created_at, updated_at, name, level, status, visibility
    ) VALUES (
      p_character_id, p_owner_id, v_now, v_now,
      coalesce(nullif(p_document->>'name',''),'Unnamed'),
      coalesce(nullif(p_document->>'level','')::integer,1),
      nullif(p_document->>'status',''),
      coalesce(nullif(p_document->>'visibility',''),'private')
    );
  ELSIF v_row.user_id IS DISTINCT FROM p_owner_id THEN
    RAISE EXCEPTION 'Provisioning cannot change character owner' USING ERRCODE = '42501';
  END IF;

  PERFORM public.apply_character_relational_document(p_character_id, p_document, v_now);
  RETURN jsonb_build_object('status','upserted','id',p_character_id);
END;
$$;

--
-- Name: prune_codex_change_logs_to_latest_ten(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prune_codex_change_logs_to_latest_ten() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  DELETE FROM public.codex_change_logs c
  WHERE c.entity_type = NEW.entity_type
    AND c.entity_id = NEW.entity_id
    AND c.id NOT IN (
      SELECT id
      FROM public.codex_change_logs
      WHERE entity_type = NEW.entity_type
        AND entity_id = NEW.entity_id
      ORDER BY changed_at DESC, id DESC
      LIMIT 10
    );
  RETURN NEW;
END;
$$;

--
-- Name: remove_campaign_character_relational(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.remove_campaign_character_relational(p_actor_id text, p_campaign_id text, p_character_owner_id text, p_character_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_campaign public.campaigns%ROWTYPE;
  v_roster jsonb;
  v_remaining jsonb;
BEGIN
  IF nullif(p_actor_id,'') IS NULL OR nullif(p_campaign_id,'') IS NULL
     OR nullif(p_character_owner_id,'') IS NULL OR nullif(p_character_id,'') IS NULL THEN
    RAISE EXCEPTION 'Invalid campaign removal input' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','campaign_not_found');
  END IF;
  IF v_campaign.owner_id IS DISTINCT FROM p_actor_id
     AND p_character_owner_id IS DISTINCT FROM p_actor_id THEN
    RETURN jsonb_build_object('status','forbidden');
  END IF;

  v_roster := CASE WHEN jsonb_typeof(v_campaign.characters) = 'array'
    THEN v_campaign.characters ELSE '[]'::jsonb END;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_roster) AS roster(entry)
    WHERE coalesce(entry->>'userId', entry->>'user_id') = p_character_owner_id
      AND coalesce(entry->>'characterId', entry->>'character_id') = p_character_id
  ) THEN
    RETURN jsonb_build_object('status','character_not_found');
  END IF;

  SELECT coalesce(jsonb_agg(entry ORDER BY position), '[]'::jsonb)
  INTO v_remaining
  FROM jsonb_array_elements(v_roster) WITH ORDINALITY AS roster(entry, position)
  WHERE NOT (
    coalesce(entry->>'userId', entry->>'user_id') = p_character_owner_id
    AND coalesce(entry->>'characterId', entry->>'character_id') = p_character_id
  );

  UPDATE public.campaigns SET characters = v_remaining WHERE id = v_campaign.id;
  IF p_character_owner_id IS DISTINCT FROM v_campaign.owner_id
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_remaining) AS roster(entry)
       WHERE coalesce(entry->>'userId', entry->>'user_id') = p_character_owner_id
     ) THEN
    DELETE FROM public.campaign_members
    WHERE campaign_id = v_campaign.id AND user_id = p_character_owner_id;
  END IF;

  RETURN jsonb_build_object('status','updated');
END;
$$;

--
-- Name: rename_codex_source(text, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rename_codex_source(from_name text, to_name text, actor uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  from_collapsed text;
  to_collapsed text;
  from_key text;
  to_key text;
  candidate text;
  tables text[] := ARRAY[
    'codex_feats',
    'codex_skills',
    'codex_species',
    'codex_traits',
    'codex_parts',
    'codex_properties',
    'codex_equipment',
    'codex_archetypes',
    'codex_creature_feats'
  ];
  tbl text;
  updated_count integer;
  logged_count integer;
  counts jsonb := '{}'::jsonb;
  total integer := 0;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  from_collapsed := public.collapse_codex_source_name(from_name);
  to_collapsed := public.collapse_codex_source_name(to_name);

  FOREACH candidate IN ARRAY ARRAY[from_collapsed, to_collapsed]
  LOOP
    IF candidate IS NULL OR candidate = '' THEN
      RAISE EXCEPTION 'Source name is required.';
    END IF;
    IF char_length(candidate) > 100 THEN
      RAISE EXCEPTION 'Source name must be 100 characters or fewer.';
    END IF;
    IF position('<' IN candidate) > 0 OR position('>' IN candidate) > 0 THEN
      RAISE EXCEPTION 'Source name cannot include HTML.';
    END IF;
    IF candidate ~ ('[' || chr(1) || '-' || chr(31) || chr(127) || ']') THEN
      RAISE EXCEPTION 'Source name cannot include control characters.';
    END IF;
    IF lower(candidate COLLATE "C") = 'all' THEN
      RAISE EXCEPTION 'All is reserved and cannot be a source name.';
    END IF;
  END LOOP;

  from_key := lower(from_collapsed COLLATE "C");
  to_key := lower(to_collapsed COLLATE "C");

  FOREACH tbl IN ARRAY tables
  LOOP
    EXECUTE format($q$
      WITH candidates AS (
        SELECT id::text AS entity_id, sources AS old_sources
        FROM public.%I
        WHERE EXISTS (
          SELECT 1
          FROM unnest(sources) AS elem(value)
          WHERE public.collapse_codex_source_name(value) <> ''
            AND lower(public.collapse_codex_source_name(value) COLLATE "C") = ANY ($1::text[])
        )
      ),
      rewritten AS (
        SELECT
          c.entity_id,
          c.old_sources,
          COALESCE(
            (
              SELECT array_agg(
                deduped.spelling
                ORDER BY lower(deduped.spelling) COLLATE "C", deduped.spelling COLLATE "C"
              )
              FROM (
                SELECT DISTINCT ON (lower(mapped.spelling) COLLATE "C") mapped.spelling
                FROM (
                  SELECT
                    CASE
                      WHEN lower(tokens.collapsed COLLATE "C") = ANY ($1::text[]) THEN $2
                      ELSE tokens.collapsed
                    END AS spelling,
                    tokens.ord
                  FROM (
                    SELECT
                      public.collapse_codex_source_name(u.elem) AS collapsed,
                      u.ord
                    FROM unnest(c.old_sources) WITH ORDINALITY AS u(elem, ord)
                  ) AS tokens
                  WHERE tokens.collapsed <> ''
                ) AS mapped
                WHERE mapped.spelling <> ''
                ORDER BY lower(mapped.spelling) COLLATE "C", mapped.ord
              ) AS deduped
            ),
            ARRAY['Core']::text[]
          ) AS new_sources
        FROM candidates AS c
      ),
      changed AS (
        SELECT entity_id, old_sources, new_sources
        FROM rewritten
        WHERE old_sources IS DISTINCT FROM new_sources
      ),
      updated AS (
        UPDATE public.%I AS t
        SET sources = ch.new_sources,
            updated_at = now()
        FROM changed AS ch
        WHERE t.id::text = ch.entity_id
        RETURNING t.id::text AS entity_id, ch.old_sources, ch.new_sources
      ),
      logged AS (
        INSERT INTO public.codex_change_logs (
          entity_type,
          entity_id,
          operation,
          changed_by_user_id,
          before_data,
          after_data,
          changed_fields
        )
        SELECT
          $3,
          u.entity_id,
          'update',
          $4,
          jsonb_build_object('sources', to_jsonb(u.old_sources)),
          jsonb_build_object('sources', to_jsonb(u.new_sources)),
          jsonb_build_array(
            jsonb_build_object(
              'field', 'sources',
              'before', to_jsonb(u.old_sources),
              'after', to_jsonb(u.new_sources)
            )
          )
        FROM updated AS u
        RETURNING entity_id
      )
      SELECT
        (SELECT count(*)::int FROM updated),
        (SELECT count(*)::int FROM logged)
    $q$, tbl, tbl)
    INTO updated_count, logged_count
    USING ARRAY[from_key, to_key], to_collapsed, tbl, actor;

    IF updated_count IS NULL
       OR logged_count IS NULL
       OR updated_count <> logged_count THEN
      RAISE EXCEPTION 'rename changelog count did not match updated rows for %', tbl;
    END IF;

    counts := counts || jsonb_build_object(tbl, updated_count);
    total := total + COALESCE(updated_count, 0);
  END LOOP;

  RETURN counts || jsonb_build_object('total', total);
END;
$_$;

--
-- Name: FUNCTION rename_codex_source(from_name text, to_name text, actor uuid); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.rename_codex_source(from_name text, to_name text, actor uuid) IS 'Rename or merge one codex source on the nine sources arrays in one transaction, including changelog rows. Does not change the column default {Core} or CORE_CODEX_SOURCE. Items with no source are still saved as Core until a developer changes that default.';

--
-- Name: replace_archetype_levels(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.replace_archetype_levels(p_archetype_id text, p_levels jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  inserted integer;
begin
  if p_levels is null or jsonb_typeof(p_levels) <> 'array' then
    raise exception 'replace_archetype_levels: p_levels must be a JSON array';
  end if;

  if jsonb_array_length(p_levels) = 0 then
    raise exception 'refusing to clear all levels for archetype %', p_archetype_id;
  end if;

  delete from public.codex_archetype_levels where archetype_id = p_archetype_id;

  insert into public.codex_archetype_levels (
    archetype_id, level, feats, skills, powers, techniques, armaments, equipment,
    remove_feats, remove_powers, remove_techniques, remove_armaments, notes
  )
  select
    p_archetype_id,
    (e ->> 'level')::int,
    e ->> 'feats', e ->> 'skills', e ->> 'powers', e ->> 'techniques',
    e ->> 'armaments', e ->> 'equipment', e ->> 'remove_feats', e ->> 'remove_powers',
    e ->> 'remove_techniques', e ->> 'remove_armaments', e ->> 'notes'
  from jsonb_array_elements(p_levels) e;

  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

--
-- Name: resolve_character_reference(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.resolve_character_reference(p_kind text, p_source_id text, p_name text, p_owner_id text) RETURNS TABLE(source_kind text, reference_id text)
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE match_count integer;
BEGIN
  IF nullif(p_source_id, '') IS NULL AND nullif(p_name, '') IS NULL THEN
    RAISE EXCEPTION 'Character % reference has neither ID nor name', p_kind
      USING ERRCODE = '22023';
  END IF;

  SELECT count(*)::integer, min(c.source_kind), min(c.id)
  INTO match_count, source_kind, reference_id
  FROM (
    SELECT 'codex'::text AS source_kind, id, name FROM public.codex_species
      WHERE p_kind = 'species'
    UNION ALL SELECT 'user', id, name FROM public.user_species
      WHERE p_kind = 'species' AND user_id = p_owner_id
    UNION ALL SELECT 'codex', id, name FROM public.codex_feats
      WHERE p_kind = 'feat'
    UNION ALL SELECT 'codex', id, name FROM public.codex_skills
      WHERE p_kind = 'skill'
    UNION ALL SELECT 'codex', id, name FROM public.codex_traits
      WHERE p_kind = 'trait'
    UNION ALL SELECT 'codex', id, name FROM public.codex_archetypes
      WHERE p_kind = 'archetype'
    UNION ALL SELECT 'official', id, name FROM public.official_powers
      WHERE p_kind = 'power'
    UNION ALL SELECT 'user', id, name FROM public.user_powers
      WHERE p_kind = 'power' AND user_id = p_owner_id
    UNION ALL SELECT 'official', id, name FROM public.official_techniques
      WHERE p_kind = 'technique'
    UNION ALL SELECT 'user', id, name FROM public.user_techniques
      WHERE p_kind = 'technique' AND user_id = p_owner_id
    UNION ALL SELECT 'official_empowered', id, name
      FROM public.official_empowered_techniques
      WHERE p_kind = 'technique'
    UNION ALL SELECT 'user_empowered', id, name
      FROM public.user_empowered_techniques
      WHERE p_kind = 'technique' AND user_id = p_owner_id
    UNION ALL SELECT 'official', id, name FROM public.official_items
      WHERE p_kind = 'item'
    UNION ALL SELECT 'user', id, name FROM public.user_items
      WHERE p_kind = 'item' AND user_id = p_owner_id
    UNION ALL SELECT 'codex', id, name FROM public.codex_equipment
      WHERE p_kind = 'item'
    UNION ALL SELECT 'codex', id, name FROM public.codex_parts
      WHERE p_kind = 'part'
    UNION ALL SELECT 'codex', id, name FROM public.codex_properties
      WHERE p_kind = 'property'
  ) c
  WHERE (nullif(p_source_id, '') IS NOT NULL AND c.id = p_source_id)
     OR (nullif(p_source_id, '') IS NULL AND p_name IS NOT NULL
         AND lower(c.name) = lower(p_name));

  IF match_count > 1 THEN
    RAISE EXCEPTION 'Ambiguous character % reference (id %, name %)',
      p_kind, p_source_id, p_name USING ERRCODE = '23514';
  END IF;
  IF match_count = 0 THEN
    source_kind := 'unresolved';
    reference_id := NULL;
  END IF;
  RETURN NEXT;
END;
$$;

--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;

--
-- Name: role_policy_limits_for_role(public."UserRole"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.role_policy_limits_for_role(p_role public."UserRole") RETURNS TABLE(max_characters integer, max_custom_powers integer, max_custom_techniques integer, max_custom_armaments integer, max_custom_creatures integer)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_row public.role_policies%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.role_policies WHERE role = p_role;
  IF FOUND THEN
    max_characters := v_row.max_characters;
    max_custom_powers := v_row.max_custom_powers;
    max_custom_techniques := v_row.max_custom_techniques;
    max_custom_armaments := v_row.max_custom_armaments;
    max_custom_creatures := v_row.max_custom_creatures;
    RETURN NEXT;
    RETURN;
  END IF;

  CASE p_role
    WHEN 'new_player' THEN
      max_characters := 3;
      max_custom_powers := 20;
      max_custom_techniques := 20;
      max_custom_armaments := 15;
      max_custom_creatures := 10;
    WHEN 'playtester' THEN
      max_characters := 6;
      max_custom_powers := 35;
      max_custom_techniques := 35;
      max_custom_armaments := 25;
      max_custom_creatures := 25;
    WHEN 'developer' THEN
      max_characters := 15;
      max_custom_powers := 100;
      max_custom_techniques := 100;
      max_custom_armaments := 80;
      max_custom_creatures := 100;
    WHEN 'admin' THEN
      max_characters := 9999;
      max_custom_powers := 9999;
      max_custom_techniques := 9999;
      max_custom_armaments := 9999;
      max_custom_creatures := 9999;
    ELSE
      max_characters := 3;
      max_custom_powers := 20;
      max_custom_techniques := 20;
      max_custom_armaments := 15;
      max_custom_creatures := 10;
  END CASE;
  RETURN NEXT;
END;
$$;

--
-- Name: set_updated_at_timestamp(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at_timestamp() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

--
-- Name: sync_character_child_tables(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_character_child_tables(p_character_id text, p_document jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_owner_id text;
  v_collection text;
  v_duplicate text;
  v_entry record;
  v_source_id text;
  v_name text;
  v_source_kind text;
  v_reference_id text;
  v_species_ids jsonb;
  v_species_names jsonb;
  v_ancestry jsonb;
  v_equipment jsonb;
  v_position integer;
  v_trait_position integer;
  v_seen text[];
  v_key text;
  v_skip_inventory boolean;
BEGIN
  SELECT user_id INTO v_owner_id FROM public.characters WHERE id = p_character_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Character % not found', p_character_id USING ERRCODE = 'P0002';
  END IF;
  IF jsonb_typeof(p_document) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Character data must be an object' USING ERRCODE = '22023';
  END IF;
  PERFORM public.assert_character_document_mapped(p_document);

  v_skip_inventory := coalesce(current_setting('app.skip_inventory_full_sync', true), '') = 'on';

  FOREACH v_collection IN ARRAY ARRAY[
    'feats','archetypeFeats','skills','powers','techniques','traits',
    'conditions','namedNotes','proficiencies'
  ] LOOP
    IF p_document ? v_collection AND p_document->v_collection <> 'null'::jsonb
       AND jsonb_typeof(p_document->v_collection) <> 'array'
       AND NOT (v_collection = 'skills'
                AND jsonb_typeof(p_document->v_collection) = 'object') THEN
      RAISE EXCEPTION 'Character % must be an array', v_collection
        USING ERRCODE = '22023';
    END IF;
    SELECT q.ref INTO v_duplicate FROM (
      SELECT coalesce(nullif(x.value->>'id',''), nullif(x.value->>'name',''),
        CASE WHEN jsonb_typeof(x.value) = 'string' THEN x.value #>> '{}' END) AS ref,
        count(DISTINCT x.value) AS versions
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(p_document->v_collection) = 'array'
          THEN p_document->v_collection ELSE '[]'::jsonb END
      ) x GROUP BY 1
    ) q WHERE q.ref IS NOT NULL AND q.versions > 1 LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'Conflicting duplicate % reference %', v_collection, v_duplicate
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  DELETE FROM public.character_species WHERE character_id = p_character_id;
  DELETE FROM public.character_feats WHERE character_id = p_character_id;
  DELETE FROM public.character_skills WHERE character_id = p_character_id;
  DELETE FROM public.character_traits WHERE character_id = p_character_id;
  DELETE FROM public.character_powers WHERE character_id = p_character_id;
  DELETE FROM public.character_techniques WHERE character_id = p_character_id;
  IF NOT v_skip_inventory THEN
    DELETE FROM public.character_inventory WHERE character_id = p_character_id;
  END IF;
  DELETE FROM public.character_conditions WHERE character_id = p_character_id;
  DELETE FROM public.character_named_notes WHERE character_id = p_character_id;
  DELETE FROM public.character_library_section_preferences WHERE character_id = p_character_id;
  DELETE FROM public.character_note_section_preferences WHERE character_id = p_character_id;
  DELETE FROM public.character_archetype_choices WHERE character_id = p_character_id;
  DELETE FROM public.character_proficiencies WHERE character_id = p_character_id;
  DELETE FROM public.character_temp_modifiers WHERE character_id = p_character_id;
  DELETE FROM public.character_affiliations WHERE character_id = p_character_id;
  DELETE FROM public.character_ability_components WHERE character_id = p_character_id;

  -- Single species, explicit mixed pair, or the pre-speciesIds mixed:<a>+<b>
  -- legacy alias. Each slot retains the saved source ID/name even if its user
  -- library row is subsequently deleted.
  v_ancestry := p_document->'ancestry';
  IF jsonb_typeof(v_ancestry) = 'object' THEN
    v_species_names := v_ancestry->'speciesNames';
    IF jsonb_typeof(v_ancestry->'speciesIds') = 'array' THEN
      v_species_ids := v_ancestry->'speciesIds';
    ELSIF v_ancestry->>'id' ~ '^mixed:[^+]+\+[^+]+$' THEN
      v_species_ids := jsonb_build_array(
        split_part(split_part(v_ancestry->>'id',':',2),'+',1),
        split_part(split_part(v_ancestry->>'id',':',2),'+',2));
    ELSE
      v_species_ids := jsonb_build_array(v_ancestry->'id');
    END IF;
    IF jsonb_array_length(v_species_ids) > 2 THEN
      RAISE EXCEPTION 'Character ancestry has more than two species'
        USING ERRCODE = '22023';
    END IF;
    FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(v_species_ids)
      WITH ORDINALITY LOOP
      v_source_id := nullif(v_entry.value #>> '{}','');
      v_name := CASE
        WHEN jsonb_typeof(v_species_names) = 'array'
          THEN v_species_names->>(v_entry.ordinality::integer - 1)
        WHEN jsonb_array_length(v_species_ids) = 2
          THEN nullif(trim(split_part(v_ancestry->>'name',' / ',v_entry.ordinality::integer)),'')
        ELSE coalesce(v_ancestry->>'name', p_document->>'species') END;
      IF v_source_id IS NULL AND v_name IS NULL THEN CONTINUE; END IF;
      SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
      FROM public.resolve_character_reference('species', v_source_id, v_name, v_owner_id);
      INSERT INTO public.character_species (
        character_id, position, source_kind, source_id, name_snapshot,
        codex_species_id, user_species_id
      ) VALUES (
        p_character_id, v_entry.ordinality, v_source_kind, v_source_id, v_name,
        CASE WHEN v_source_kind = 'codex' THEN v_reference_id END,
        CASE WHEN v_source_kind = 'user' THEN v_reference_id END
      );
    END LOOP;
  ELSIF nullif(p_document->>'species','') IS NOT NULL THEN
    v_name := p_document->>'species';
    SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
    FROM public.resolve_character_reference('species', NULL, v_name, v_owner_id);
    INSERT INTO public.character_species (
      character_id, position, source_kind, name_snapshot,
      codex_species_id, user_species_id
    ) VALUES (
      p_character_id, 1, v_source_kind, v_name,
      CASE WHEN v_source_kind = 'codex' THEN v_reference_id END,
      CASE WHEN v_source_kind = 'user' THEN v_reference_id END
    );
  END IF;

  -- Feats and archetype feats retain first-entry order after exact dedupe.
  FOREACH v_collection IN ARRAY ARRAY['feats','archetypeFeats'] LOOP
    v_seen := ARRAY[]::text[];
    FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_document->v_collection) = 'array'
        THEN p_document->v_collection ELSE '[]'::jsonb END
    ) WITH ORDINALITY LOOP
      v_source_id := nullif(v_entry.value->>'id','');
      v_name := coalesce(nullif(v_entry.value->>'name',''),
        CASE WHEN jsonb_typeof(v_entry.value) = 'string'
          THEN v_entry.value #>> '{}' END);
      v_key := coalesce(v_source_id, v_name);
      IF v_key = ANY(v_seen) THEN CONTINUE; END IF;
      v_seen := array_append(v_seen, v_key);
      SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
      FROM public.resolve_character_reference('feat', v_source_id, v_name, v_owner_id);
      INSERT INTO public.character_feats (
        character_id, feat_kind, position, feat_id, source_id, name_snapshot,
        description_snapshot, current_uses, custom_name, note
      ) VALUES (
        p_character_id,
        CASE WHEN v_collection = 'feats' THEN 'character' ELSE 'archetype' END,
        v_entry.ordinality,
        CASE WHEN v_source_kind = 'codex' THEN v_reference_id END,
        v_source_id, v_name, v_entry.value->>'description',
        nullif(v_entry.value->>'currentUses','')::integer,
        v_entry.value->>'customName', v_entry.value->>'note'
      );
    END LOOP;
  END LOOP;

  -- Skill rows may be an old id→rank object or current lean row array.
  v_seen := ARRAY[]::text[];
  FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_document->'skills') = 'array'
      THEN p_document->'skills'
      WHEN jsonb_typeof(p_document->'skills') = 'object' THEN
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id',key,'skill_val',value)
          ORDER BY key),'[]'::jsonb) FROM jsonb_each(p_document->'skills'))
      ELSE '[]'::jsonb END
  ) WITH ORDINALITY LOOP
    v_source_id := nullif(v_entry.value->>'id','');
    v_name := coalesce(nullif(v_entry.value->>'name',''),
      CASE WHEN jsonb_typeof(v_entry.value) = 'string'
        THEN v_entry.value #>> '{}' END);
    v_key := coalesce(v_source_id, v_name);
    IF v_key = ANY(v_seen) THEN CONTINUE; END IF;
    v_seen := array_append(v_seen, v_key);
    SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
    FROM public.resolve_character_reference('skill', v_source_id, v_name, v_owner_id);
    INSERT INTO public.character_skills (
      character_id, position, skill_id, source_id, name_snapshot,
      category_snapshot, base_skill_snapshot, skill_val, proficient,
      selected_ability, selected_base_skill_source_id, selected_base_skill_id
    ) VALUES (
      p_character_id, v_entry.ordinality,
      CASE WHEN v_source_kind = 'codex' THEN v_reference_id END,
      v_source_id, v_name, v_entry.value->>'category', v_entry.value->>'baseSkill',
      coalesce(nullif(v_entry.value->>'skill_val','')::integer, 0),
      coalesce(nullif(v_entry.value->>'prof','')::boolean, false),
      v_entry.value->>'ability', v_entry.value->>'selectedBaseSkillId',
      (SELECT id FROM public.codex_skills
        WHERE id = v_entry.value->>'selectedBaseSkillId')
    );
  END LOOP;

  FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(v_ancestry->'selectedSpeciesSkillIds') = 'array'
      THEN v_ancestry->'selectedSpeciesSkillIds' ELSE '[]'::jsonb END
  ) WITH ORDINALITY LOOP
    v_source_id := v_entry.value #>> '{}';
    UPDATE public.character_skills
    SET species_selected = true,
        species_selection_position = v_entry.ordinality::smallint
    WHERE character_id = p_character_id AND source_id = v_source_id;
    IF NOT FOUND THEN
      SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
      FROM public.resolve_character_reference('skill', v_source_id, NULL, v_owner_id);
      SELECT coalesce(max(position),0) + 1 INTO v_position
      FROM public.character_skills WHERE character_id = p_character_id;
      INSERT INTO public.character_skills (
        character_id, position, skill_id, source_id, name_snapshot,
        selection_present, species_selected, species_selection_position
      ) VALUES (
        p_character_id, v_position,
        CASE WHEN v_source_kind = 'codex' THEN v_reference_id END,
        v_source_id,
        (SELECT name FROM public.codex_skills WHERE id = v_reference_id),
        false, true, v_entry.ordinality::smallint
      );
    END IF;
  END LOOP;

  FOR v_entry IN SELECT key, value FROM jsonb_each_text(
    CASE WHEN jsonb_typeof(p_document#>'{tempModifiers,skills}') = 'object'
      THEN p_document#>'{tempModifiers,skills}' ELSE '{}'::jsonb END
  ) LOOP
    UPDATE public.character_skills SET temp_delta = v_entry.value::integer
    WHERE character_id = p_character_id AND source_id = v_entry.key;
    IF NOT FOUND THEN
      SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
      FROM public.resolve_character_reference('skill', v_entry.key, NULL, v_owner_id);
      SELECT coalesce(max(position),0) + 1 INTO v_position
      FROM public.character_skills WHERE character_id = p_character_id;
      INSERT INTO public.character_skills (
        character_id, position, skill_id, source_id, name_snapshot,
        selection_present, temp_delta
      ) VALUES (
        p_character_id, v_position,
        CASE WHEN v_source_kind = 'codex' THEN v_reference_id END,
        v_entry.key,
        (SELECT name FROM public.codex_skills WHERE id = v_reference_id),
        false, v_entry.value::integer
      );
    END IF;
  END LOOP;

  -- Trait selection/state is split by role, preserving mixed-species slot and
  -- single-species option-parent relationships. Name-keyed use counters are
  -- kept by name even when several Codex traits share that name.
  v_trait_position := 0;
  FOR v_entry IN SELECT value FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(v_ancestry->'selectedTraits') = 'array'
      THEN v_ancestry->'selectedTraits' ELSE '[]'::jsonb END
  ) LOOP
    v_trait_position := v_trait_position + 1;
    PERFORM public.insert_character_trait_selection(
      p_character_id, v_trait_position, 'ancestry', v_entry.value #>> '{}');
  END LOOP;
  IF nullif(v_ancestry->>'selectedFlaw','') IS NOT NULL THEN
    v_trait_position := v_trait_position + 1;
    PERFORM public.insert_character_trait_selection(
      p_character_id, v_trait_position, 'flaw', v_ancestry->>'selectedFlaw');
  END IF;
  IF nullif(v_ancestry->>'selectedCharacteristic','') IS NOT NULL THEN
    v_trait_position := v_trait_position + 1;
    PERFORM public.insert_character_trait_selection(
      p_character_id, v_trait_position, 'characteristic',
      v_ancestry->>'selectedCharacteristic');
  END IF;
  FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(v_ancestry->'selectedSpeciesTraits') = 'array'
      THEN v_ancestry->'selectedSpeciesTraits' ELSE '[]'::jsonb END
  ) WITH ORDINALITY LOOP
    v_trait_position := v_trait_position + 1;
    PERFORM public.insert_character_trait_selection(
      p_character_id, v_trait_position, 'species', v_entry.value #>> '{}',
      NULL, v_entry.ordinality::smallint);
  END LOOP;
  FOR v_entry IN SELECT key, value FROM jsonb_each_text(
    CASE WHEN jsonb_typeof(v_ancestry->'selectedSpeciesTraitChoices') = 'object'
      THEN v_ancestry->'selectedSpeciesTraitChoices' ELSE '{}'::jsonb END
  ) LOOP
    v_trait_position := v_trait_position + 1;
    PERFORM public.insert_character_trait_selection(
      p_character_id, v_trait_position, 'choice', v_entry.value,
      NULL, NULL, v_entry.key);
  END LOOP;
  FOR v_entry IN SELECT value FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_document->'traits') = 'array'
      THEN p_document->'traits' ELSE '[]'::jsonb END
  ) LOOP
    v_trait_position := v_trait_position + 1;
    IF jsonb_typeof(v_entry.value) = 'string' THEN
      PERFORM public.insert_character_trait_selection(
        p_character_id, v_trait_position, 'owned', NULL, v_entry.value #>> '{}');
    ELSE
      PERFORM public.insert_character_trait_selection(
        p_character_id, v_trait_position, 'owned', v_entry.value->>'id',
        v_entry.value->>'name');
    END IF;
  END LOOP;
  FOR v_entry IN SELECT key, value FROM jsonb_each_text(
    CASE WHEN jsonb_typeof(p_document->'traitUses') = 'object'
      THEN p_document->'traitUses' ELSE '{}'::jsonb END
  ) LOOP
    v_trait_position := v_trait_position + 1;
    PERFORM public.insert_character_trait_selection(
      p_character_id, v_trait_position, 'uses', NULL, v_entry.key,
      NULL, NULL, v_entry.value::integer);
  END LOOP;
  FOR v_entry IN SELECT key, value FROM jsonb_each(
    CASE WHEN jsonb_typeof(p_document->'traitCustomizations') = 'object'
      THEN p_document->'traitCustomizations' ELSE '{}'::jsonb END
  ) LOOP
    v_trait_position := v_trait_position + 1;
    PERFORM public.insert_character_trait_selection(
      p_character_id, v_trait_position, 'customization', v_entry.key,
      NULL, NULL, NULL, NULL,
      v_entry.value->>'customName', v_entry.value->>'note');
  END LOOP;

  -- Power and technique source matches are source-specific FKs. Deletion of
  -- user-library rows later nulls only the FK, not the snapshots.
  v_seen := ARRAY[]::text[];
  FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_document->'powers') = 'array'
      THEN p_document->'powers' ELSE '[]'::jsonb END
  ) WITH ORDINALITY LOOP
    v_source_id := nullif(v_entry.value->>'id','');
    v_name := coalesce(nullif(v_entry.value->>'name',''),
      CASE WHEN jsonb_typeof(v_entry.value) = 'string'
        THEN v_entry.value #>> '{}' END);
    v_key := coalesce(v_source_id, v_name);
    IF v_key = ANY(v_seen) THEN CONTINUE; END IF;
    v_seen := array_append(v_seen, v_key);
    SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
    FROM public.resolve_character_reference('power', v_source_id, v_name, v_owner_id);
    INSERT INTO public.character_powers (
      character_id, position, source_kind, source_id, name_snapshot,
      official_power_id, user_power_id, innate, selected_variant_id
    ) VALUES (
      p_character_id, v_entry.ordinality, v_source_kind, v_source_id, v_name,
      CASE WHEN v_source_kind = 'official' THEN v_reference_id END,
      CASE WHEN v_source_kind = 'user' THEN v_reference_id END,
      coalesce(nullif(v_entry.value->>'innate','')::boolean,false),
      v_entry.value->>'selectedVariantId'
    );
  END LOOP;

  v_seen := ARRAY[]::text[];
  FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_document->'techniques') = 'array'
      THEN p_document->'techniques' ELSE '[]'::jsonb END
  ) WITH ORDINALITY LOOP
    v_source_id := nullif(v_entry.value->>'id','');
    v_name := coalesce(nullif(v_entry.value->>'name',''),
      CASE WHEN jsonb_typeof(v_entry.value) = 'string'
        THEN v_entry.value #>> '{}' END);
    v_key := coalesce(v_source_id, v_name);
    IF v_key = ANY(v_seen) THEN CONTINUE; END IF;
    v_seen := array_append(v_seen, v_key);
    SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
    FROM public.resolve_character_reference('technique', v_source_id, v_name, v_owner_id);
    INSERT INTO public.character_techniques (
      character_id, position, source_kind, source_id, name_snapshot,
      official_technique_id, user_technique_id, official_empowered_id, user_empowered_id
    ) VALUES (
      p_character_id, v_entry.ordinality, v_source_kind, v_source_id, v_name,
      CASE WHEN v_source_kind = 'official' THEN v_reference_id END,
      CASE WHEN v_source_kind = 'user' THEN v_reference_id END,
      CASE WHEN v_source_kind = 'official_empowered' THEN v_reference_id END,
      CASE WHEN v_source_kind = 'user_empowered' THEN v_reference_id END
    );
  END LOOP;

  -- Current saver uses weapons/shields/armor/items/accessories. Legacy
  -- inventory is accepted only if identical to items; otherwise it is unique
  -- information and the migration fails until explicitly mapped.
  IF NOT v_skip_inventory THEN
  v_equipment := p_document->'equipment';
  IF jsonb_typeof(v_equipment) = 'object' THEN
    IF v_equipment ? 'inventory' AND v_equipment->'inventory' <> 'null'::jsonb
       AND v_equipment->'inventory' IS DISTINCT FROM v_equipment->'items' THEN
      RAISE EXCEPTION 'Non-duplicate equipment.inventory needs review'
        USING ERRCODE = '22023';
    END IF;
    FOR v_entry IN SELECT key, value FROM jsonb_each(v_equipment)
      ORDER BY CASE WHEN key IN ('mainHand','offHand') THEN 1 ELSE 0 END, key LOOP
      IF v_entry.key NOT IN ('weapons','shields','armor','items','accessories',
                             'inventory','mainHand','offHand') THEN
        RAISE EXCEPTION 'Unknown equipment key %', v_entry.key USING ERRCODE = '22023';
      END IF;
      IF v_entry.key IN ('weapons','shields','armor','items','accessories') THEN
        IF jsonb_typeof(v_entry.value) = 'array' THEN
          FOR v_position IN 1..jsonb_array_length(v_entry.value) LOOP
            PERFORM public.insert_character_inventory_item(
              p_character_id, v_owner_id,
              CASE v_entry.key WHEN 'weapons' THEN 'weapon'
                WHEN 'shields' THEN 'shield' WHEN 'items' THEN 'equipment'
                WHEN 'accessories' THEN 'accessory' ELSE 'armor' END,
              v_position, v_entry.value->(v_position - 1));
          END LOOP;
        ELSIF v_entry.value <> 'null'::jsonb THEN
          IF v_entry.key <> 'armor' THEN
            RAISE EXCEPTION 'Equipment % must be an array', v_entry.key
              USING ERRCODE = '22023';
          END IF;
          PERFORM public.insert_character_inventory_item(
            p_character_id, v_owner_id, 'armor', 1, v_entry.value, 'armor');
        END IF;
      ELSIF v_entry.key IN ('mainHand','offHand')
            AND v_entry.value <> 'null'::jsonb THEN
        v_collection := CASE
          WHEN v_entry.value->>'type' = 'shield' THEN 'shield'
          WHEN v_entry.value->>'type' = 'armor' THEN 'armor'
          ELSE 'weapon' END;
        SELECT coalesce(max(position),0) + 1 INTO v_position
        FROM public.character_inventory
        WHERE character_id = p_character_id AND category = v_collection;
        PERFORM public.insert_character_inventory_item(
          p_character_id, v_owner_id, v_collection, v_position,
          v_entry.value, v_entry.key);
      END IF;
    END LOOP;
  END IF;
  END IF;

  FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_document->'conditions') = 'array'
      THEN p_document->'conditions' ELSE '[]'::jsonb END
  ) WITH ORDINALITY LOOP
    INSERT INTO public.character_conditions (
      character_id, position, name, level, decaying, description
    ) VALUES (
      p_character_id, v_entry.ordinality, v_entry.value->>'name',
      coalesce(nullif(v_entry.value->>'level','')::integer,1),
      coalesce(nullif(v_entry.value->>'decaying','')::boolean,false),
      v_entry.value->>'description'
    );
  END LOOP;

  FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_document->'namedNotes') = 'array'
      THEN p_document->'namedNotes' ELSE '[]'::jsonb END
  ) WITH ORDINALITY LOOP
    INSERT INTO public.character_named_notes (
      character_id, position, note_id, name, content, hidden
    ) VALUES (
      p_character_id, v_entry.ordinality, v_entry.value->>'id',
      v_entry.value->>'name', coalesce(v_entry.value->>'content',''),
      nullif(v_entry.value->>'hidden','')::boolean
    );
  END LOOP;

  FOR v_entry IN SELECT key, value FROM jsonb_each(
    CASE WHEN jsonb_typeof(p_document->'librarySectionVisibility') = 'object'
      THEN p_document->'librarySectionVisibility' ELSE '{}'::jsonb END
  ) LOOP
    INSERT INTO public.character_library_section_preferences (
      character_id, section_id, visible
    ) VALUES (
      p_character_id, v_entry.key, (v_entry.value #>> '{}')::boolean
    );
  END LOOP;

  FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_document->'notesSectionOrder') = 'array'
      THEN p_document->'notesSectionOrder' ELSE '[]'::jsonb END
  ) WITH ORDINALITY LOOP
    INSERT INTO public.character_note_section_preferences (
      character_id, section_id, position
    ) VALUES (
      p_character_id, v_entry.value #>> '{}', v_entry.ordinality
    );
  END LOOP;

  FOR v_entry IN SELECT key, value FROM jsonb_each(
    CASE WHEN jsonb_typeof(p_document->'notesSectionVisibility') = 'object'
      THEN p_document->'notesSectionVisibility' ELSE '{}'::jsonb END
  ) LOOP
    INSERT INTO public.character_note_section_preferences (
      character_id, section_id, visible
    ) VALUES (
      p_character_id, v_entry.key, (v_entry.value #>> '{}')::boolean
    ) ON CONFLICT (character_id, section_id) DO UPDATE
      SET visible = EXCLUDED.visible;
  END LOOP;

  FOR v_entry IN SELECT key, value FROM jsonb_each_text(
    CASE WHEN jsonb_typeof(p_document->'archetypeChoices') = 'object'
      THEN p_document->'archetypeChoices' ELSE '{}'::jsonb END
  ) LOOP
    INSERT INTO public.character_archetype_choices (
      character_id, milestone_level, choice
    ) VALUES (p_character_id, v_entry.key::integer, v_entry.value);
  END LOOP;

  v_seen := ARRAY[]::text[];
  FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_document->'proficiencies') = 'array'
      THEN p_document->'proficiencies' ELSE '[]'::jsonb END
  ) WITH ORDINALITY LOOP
    v_key := coalesce(v_entry.value->>'id',v_entry.value->>'name');
    IF v_key = ANY(v_seen) THEN CONTINUE; END IF;
    v_seen := array_append(v_seen, v_key);
    v_source_id := nullif(v_entry.value->>'refId','');
    v_name := v_entry.value->>'name';
    IF v_entry.value->>'kind' = 'custom' THEN
      v_source_kind := 'unresolved'; v_reference_id := NULL;
    ELSE
      SELECT source_kind, reference_id INTO v_source_kind, v_reference_id
      FROM public.resolve_character_reference(
        CASE WHEN v_entry.value->>'kind' = 'item_property' THEN 'property'
          ELSE 'part' END, v_source_id, v_name, v_owner_id);
    END IF;
    INSERT INTO public.character_proficiencies (
      character_id, position, kind, source_id, ref_id, name, part_id,
      property_id, damage_type, op_1_level, op_2_level, op_3_level,
      base_tp, op_1_tp, op_2_tp, op_3_tp, custom
    ) VALUES (
      p_character_id, v_entry.ordinality, v_entry.value->>'kind',
      v_entry.value->>'id', v_source_id, v_name,
      CASE WHEN v_entry.value->>'kind' IN ('power_part','technique_part')
             AND v_source_kind = 'codex' THEN v_reference_id END,
      CASE WHEN v_entry.value->>'kind' = 'item_property'
             AND v_source_kind = 'codex' THEN v_reference_id END,
      v_entry.value->>'damageType',
      nullif(v_entry.value->>'op1Level','')::integer,
      nullif(v_entry.value->>'op2Level','')::integer,
      nullif(v_entry.value->>'op3Level','')::integer,
      nullif(v_entry.value->>'baseTP','')::numeric,
      nullif(v_entry.value->>'op1TP','')::numeric,
      nullif(v_entry.value->>'op2TP','')::numeric,
      nullif(v_entry.value->>'op3TP','')::numeric,
      coalesce(nullif(v_entry.value->>'custom','')::boolean,false)
    );
  END LOOP;

  IF jsonb_typeof(p_document->'tempModifiers') = 'object' THEN
    INSERT INTO public.character_temp_modifiers (
      character_id, speed, evasion, damage_reduction, critical_range, terminal,
      ability_strength, ability_vitality, ability_agility, ability_acuity,
      ability_intelligence, ability_charisma, defense_might, defense_fortitude,
      defense_reflex, defense_discernment, defense_mental_fortitude,
      defense_resolve, apply_ability_to_resource_maxima
    ) VALUES (
      p_character_id,
      nullif(p_document#>>'{tempModifiers,speed}','')::integer,
      nullif(p_document#>>'{tempModifiers,evasion}','')::integer,
      nullif(p_document#>>'{tempModifiers,damageReduction}','')::integer,
      nullif(p_document#>>'{tempModifiers,criticalRange}','')::integer,
      nullif(p_document#>>'{tempModifiers,terminal}','')::integer,
      nullif(p_document#>>'{tempModifiers,abilities,strength}','')::integer,
      nullif(p_document#>>'{tempModifiers,abilities,vitality}','')::integer,
      nullif(p_document#>>'{tempModifiers,abilities,agility}','')::integer,
      nullif(p_document#>>'{tempModifiers,abilities,acuity}','')::integer,
      nullif(p_document#>>'{tempModifiers,abilities,intelligence}','')::integer,
      nullif(p_document#>>'{tempModifiers,abilities,charisma}','')::integer,
      nullif(p_document#>>'{tempModifiers,defenses,might}','')::integer,
      nullif(p_document#>>'{tempModifiers,defenses,fortitude}','')::integer,
      nullif(p_document#>>'{tempModifiers,defenses,reflex}','')::integer,
      nullif(p_document#>>'{tempModifiers,defenses,discernment}','')::integer,
      nullif(p_document#>>'{tempModifiers,defenses,mentalFortitude}','')::integer,
      nullif(p_document#>>'{tempModifiers,defenses,resolve}','')::integer,
      nullif(p_document#>>'{tempModifiers,applyAbilityToResourceMaxima}','')::boolean
    );
  END IF;

  FOREACH v_collection IN ARRAY ARRAY['allies','organizations'] LOOP
    IF p_document ? v_collection AND p_document->v_collection <> 'null'::jsonb
       AND jsonb_typeof(p_document->v_collection) <> 'array' THEN
      RAISE EXCEPTION 'Character % must be an array', v_collection
        USING ERRCODE = '22023';
    END IF;
    FOR v_entry IN SELECT value, ordinality FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_document->v_collection) = 'array'
        THEN p_document->v_collection ELSE '[]'::jsonb END
    ) WITH ORDINALITY LOOP
      IF jsonb_typeof(v_entry.value) = 'object'
         AND EXISTS (SELECT 1 FROM jsonb_object_keys(v_entry.value) k
                     WHERE k <> 'name') THEN
        RAISE EXCEPTION 'Legacy % has unmapped object fields', v_collection
          USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.character_affiliations (
        character_id, affiliation_kind, position, name
      ) VALUES (
        p_character_id,
        CASE WHEN v_collection = 'allies' THEN 'ally' ELSE 'organization' END,
        v_entry.ordinality,
        CASE WHEN jsonb_typeof(v_entry.value) = 'string'
          THEN v_entry.value #>> '{}' ELSE v_entry.value->>'name' END
      );
    END LOOP;
  END LOOP;

  FOREACH v_collection IN ARRAY ARRAY['baseAbilities','ancestryAbilities'] LOOP
    IF p_document ? v_collection AND p_document->v_collection <> 'null'::jsonb THEN
      IF jsonb_typeof(p_document->v_collection) <> 'object' THEN
        RAISE EXCEPTION 'Character % must be an object', v_collection
          USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.character_ability_components (
        character_id, component_kind, strength, vitality, agility,
        acuity, intelligence, charisma
      ) VALUES (
        p_character_id,
        CASE WHEN v_collection = 'baseAbilities' THEN 'base' ELSE 'ancestry' END,
        nullif(p_document#>>ARRAY[v_collection,'strength'],'')::integer,
        nullif(p_document#>>ARRAY[v_collection,'vitality'],'')::integer,
        nullif(p_document#>>ARRAY[v_collection,'agility'],'')::integer,
        nullif(p_document#>>ARRAY[v_collection,'acuity'],'')::integer,
        nullif(p_document#>>ARRAY[v_collection,'intelligence'],'')::integer,
        nullif(p_document#>>ARRAY[v_collection,'charisma'],'')::integer
      );
    END IF;
  END LOOP;
END;
$_$;

--
-- Name: sync_character_cutover_scalars(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_character_cutover_scalars(p_character_id text, p_document jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF jsonb_typeof(p_document) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Character % data must be an object', p_character_id
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.characters SET
    innate_energy = nullif(p_document->>'innateEnergy','')::integer,
    training_points_spent = nullif(p_document->>'trainingPointsSpent','')::numeric
  WHERE id = p_character_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Character % not found', p_character_id USING ERRCODE = 'P0002';
  END IF;
END;
$$;

--
-- Name: sync_character_scalar_columns(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_character_scalar_columns(p_character_id text, p_document jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $_$
DECLARE
  d jsonb;
  archetype_ref text;
BEGIN
  IF jsonb_typeof(p_document) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Character % data must be an object', p_character_id
      USING ERRCODE = '22023';
  END IF;
  d := coalesce(p_document->'defenseVals', p_document->'defenseSkills');
  archetype_ref := nullif(p_document#>>'{archetype,id}', '');

  UPDATE public.characters c SET
    experience = coalesce(nullif(p_document->>'experience',''),
                          nullif(p_document->>'xp',''))::integer,
    portrait = coalesce(p_document->>'portrait', p_document->>'portraitUrl',
                        p_document->>'portrait_url'),
    gender = p_document->>'gender',
    description = p_document->>'description',
    notes = p_document->>'notes',
    backstory = p_document->>'backstory',
    appearance = p_document->>'appearance',
    archetype_desc = p_document->>'archetypeDesc',
    age = p_document->>'age',
    height = nullif(p_document->>'height','')::numeric,
    weight = nullif(p_document->>'weight','')::numeric,
    currency = nullif(p_document->>'currency','')::numeric,
    health_points = coalesce(nullif(p_document->>'healthPoints',''),
                             nullif(p_document#>>'{health_energy_points,health}',''))::integer,
    energy_points = coalesce(nullif(p_document->>'energyPoints',''),
                             nullif(p_document#>>'{health_energy_points,energy}',''))::integer,
    innate_energy = nullif(p_document->>'innateEnergy','')::integer,
    training_points_spent = nullif(p_document->>'trainingPointsSpent','')::numeric,
    current_health = coalesce(nullif(p_document->>'currentHealth',''),
                              nullif(p_document#>>'{health,current}',''))::integer,
    current_energy = coalesce(nullif(p_document->>'currentEnergy',''),
                              nullif(p_document#>>'{energy,current}',''))::integer,
    action_points = nullif(p_document->>'actionPoints','')::integer,
    state_uses_current = nullif(p_document->>'stateUsesCurrent','')::integer,
    unarmed_prowess = nullif(p_document->>'unarmedProwess','')::integer,
    speed_base = nullif(p_document->>'speedBase','')::integer,
    evasion_base = nullif(p_document->>'evasionBase','')::integer,
    pow_prof = coalesce(nullif(p_document->>'pow_prof',''),
                        nullif(p_document->>'powerProficiency',''))::integer,
    mart_prof = coalesce(nullif(p_document->>'mart_prof',''),
                         nullif(p_document->>'martialProficiency',''))::integer,
    pow_abil = p_document->>'pow_abil',
    mart_abil = p_document->>'mart_abil',
    archetype_category = CASE p_document#>>'{archetype,type}'
      WHEN 'mixed' THEN 'powered-martial'
      ELSE p_document#>>'{archetype,type}' END,
    archetype_source_id = archetype_ref,
    archetype_id = (SELECT a.id FROM public.codex_archetypes a
                    WHERE a.id = archetype_ref),
    archetype_path_id_snapshot = nullif(p_document->>'archetypePathId',''),
    archetype_path_id = (SELECT a.id FROM public.codex_archetypes a
                         WHERE a.id = nullif(p_document->>'archetypePathId','')),
    ancestry_id_snapshot = p_document#>>'{ancestry,id}',
    ancestry_name_snapshot = coalesce(p_document#>>'{ancestry,name}',
                                      p_document->>'species'),
    ancestry_mixed = (p_document#>>'{ancestry,mixed}' = 'true'
                      OR p_document#>>'{ancestry,id}' ~ '^mixed:[^+]+\+[^+]+$'),
    ancestry_size = p_document#>>'{ancestry,size}',
    ancestry_speed = nullif(p_document#>>'{ancestry,speed}','')::integer,
    ancestry_selected_size = p_document#>>'{ancestry,selectedSize}',
    ancestry_flaw_species_source_id = p_document#>>'{ancestry,selectedFlawSpeciesId}',
    ancestry_mixed_height = nullif(p_document#>>'{ancestry,mixedPhysical,aveHeight}','')::numeric,
    ancestry_mixed_weight = nullif(p_document#>>'{ancestry,mixedPhysical,aveWeight}','')::numeric,
    ancestry_mixed_adulthood = nullif(p_document#>>'{ancestry,mixedPhysical,adulthood}','')::numeric,
    ancestry_mixed_max_age = nullif(p_document#>>'{ancestry,mixedPhysical,maxAge}','')::numeric,
    speed_display_unit = p_document->>'speedDisplayUnit',
    library_powers_visible = nullif(p_document#>>'{libraryTabVisibility,powers}','')::boolean,
    library_techniques_visible = nullif(p_document#>>'{libraryTabVisibility,techniques}','')::boolean,
    library_inventory_visible = nullif(p_document#>>'{libraryTabVisibility,inventory}','')::boolean,
    library_feats_visible = nullif(p_document#>>'{libraryTabVisibility,feats}','')::boolean,
    library_proficiencies_visible = nullif(p_document#>>'{libraryTabVisibility,proficiencies}','')::boolean,
    library_notes_visible = nullif(p_document#>>'{libraryTabVisibility,notes}','')::boolean,
    last_played_at = (nullif(p_document->>'lastPlayedAt','')::timestamptz
                      AT TIME ZONE 'UTC'),
    ability_strength = nullif(p_document#>>'{abilities,strength}','')::integer,
    ability_vitality = nullif(p_document#>>'{abilities,vitality}','')::integer,
    ability_agility = nullif(p_document#>>'{abilities,agility}','')::integer,
    ability_acuity = nullif(p_document#>>'{abilities,acuity}','')::integer,
    ability_intelligence = nullif(p_document#>>'{abilities,intelligence}','')::integer,
    ability_charisma = nullif(p_document#>>'{abilities,charisma}','')::integer,
    defense_might = nullif(d->>'might','')::integer,
    defense_fortitude = nullif(d->>'fortitude','')::integer,
    defense_reflex = nullif(d->>'reflex','')::integer,
    defense_discernment = nullif(d->>'discernment','')::integer,
    defense_mental_fortitude = nullif(d->>'mentalFortitude','')::integer,
    defense_resolve = nullif(d->>'resolve','')::integer
  WHERE c.id = p_character_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Character % not found', p_character_id USING ERRCODE = 'P0002';
  END IF;
END;
$_$;

--
-- Name: sync_library_promoted_columns(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_library_promoted_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $_$
DECLARE
  payload_doc JSONB := COALESCE(NEW.payload, '{}'::jsonb);
BEGIN
  NEW.payload := payload_doc;
  IF TG_TABLE_NAME IN ('official_powers', 'user_powers') THEN
    NEW.range_steps := COALESCE(NEW.range_steps, CASE WHEN (payload_doc->'range'->>'steps') ~ '^-?[0-9]+$' THEN (payload_doc->'range'->>'steps')::INTEGER ELSE NULL END);
    NEW.duration_type := COALESCE(NEW.duration_type, payload_doc->'duration'->>'type');
    NEW.duration_value := COALESCE(NEW.duration_value, CASE WHEN (payload_doc->'duration'->>'value') ~ '^-?[0-9]+$' THEN (payload_doc->'duration'->>'value')::INTEGER ELSE NULL END);
    NEW.area_type := COALESCE(NEW.area_type, payload_doc->'area'->>'type');
    NEW.area_level := COALESCE(NEW.area_level, CASE WHEN (payload_doc->'area'->>'level') ~ '^-?[0-9]+$' THEN (payload_doc->'area'->>'level')::INTEGER ELSE NULL END);
    NEW.damage := COALESCE(NEW.damage, CASE WHEN jsonb_typeof(payload_doc->'damage') = 'array' THEN payload_doc->'damage' ELSE NULL END, '[]'::jsonb);
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME IN ('official_techniques', 'user_techniques', 'official_empowered_techniques', 'user_empowered_techniques') THEN
    NEW.range_steps := COALESCE(NEW.range_steps, CASE WHEN (payload_doc->'range'->>'steps') ~ '^-?[0-9]+$' THEN (payload_doc->'range'->>'steps')::INTEGER WHEN (payload_doc->'power'->'range'->>'steps') ~ '^-?[0-9]+$' THEN (payload_doc->'power'->'range'->>'steps')::INTEGER ELSE NULL END);
    NEW.duration_type := COALESCE(NEW.duration_type, payload_doc->'duration'->>'type', payload_doc->'power'->'duration'->>'type');
    NEW.duration_value := COALESCE(NEW.duration_value, CASE WHEN (payload_doc->'duration'->>'value') ~ '^-?[0-9]+$' THEN (payload_doc->'duration'->>'value')::INTEGER WHEN (payload_doc->'power'->'duration'->>'value') ~ '^-?[0-9]+$' THEN (payload_doc->'power'->'duration'->>'value')::INTEGER ELSE NULL END);
    NEW.damage := COALESCE(NEW.damage, CASE WHEN jsonb_typeof(payload_doc->'damage') = 'array' THEN payload_doc->'damage' WHEN jsonb_typeof(payload_doc->'power'->'damage') = 'array' THEN payload_doc->'power'->'damage' ELSE NULL END, '[]'::jsonb);
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME IN ('official_items', 'user_items') THEN
    NEW.range_steps := COALESCE(NEW.range_steps, CASE WHEN (payload_doc->>'rangeLevel') ~ '^-?[0-9]+$' THEN (payload_doc->>'rangeLevel')::INTEGER WHEN (payload_doc->'range'->>'steps') ~ '^-?[0-9]+$' THEN (payload_doc->'range'->>'steps')::INTEGER ELSE NULL END);
    NEW.is_two_handed := COALESCE(NEW.is_two_handed, CASE WHEN payload_doc ? 'isTwoHanded' THEN (payload_doc->>'isTwoHanded')::BOOLEAN ELSE NULL END);
    NEW.ability_requirement := COALESCE(NEW.ability_requirement, CASE WHEN jsonb_typeof(payload_doc->'abilityRequirement') = 'object' THEN payload_doc->'abilityRequirement' ELSE NULL END);
    NEW.costs := COALESCE(NEW.costs, CASE WHEN jsonb_typeof(payload_doc->'costs') = 'object' THEN payload_doc->'costs' ELSE NULL END);
    NEW.damage := COALESCE(NEW.damage, CASE WHEN jsonb_typeof(payload_doc->'damage') = 'array' THEN payload_doc->'damage' ELSE NULL END, '[]'::jsonb);
    NEW.properties := COALESCE(NEW.properties, CASE WHEN jsonb_typeof(payload_doc->'properties') = 'array' THEN payload_doc->'properties' ELSE NULL END, '[]'::jsonb);
    NEW.agility_reduction := COALESCE(NEW.agility_reduction, CASE WHEN (payload_doc->>'agilityReduction') ~ '^-?[0-9]+$' THEN (payload_doc->>'agilityReduction')::INTEGER ELSE NULL END);
    NEW.critical_range_increase := COALESCE(NEW.critical_range_increase, CASE WHEN (payload_doc->>'criticalRangeIncrease') ~ '^-?[0-9]+$' THEN (payload_doc->>'criticalRangeIncrease')::INTEGER ELSE NULL END);
    NEW.shield_dr := COALESCE(NEW.shield_dr, CASE WHEN jsonb_typeof(payload_doc->'shieldDR') = 'object' THEN payload_doc->'shieldDR' ELSE NULL END);
    NEW.shield_damage := COALESCE(NEW.shield_damage, CASE WHEN jsonb_typeof(payload_doc->'shieldDamage') = 'object' THEN payload_doc->'shieldDamage' ELSE NULL END);
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$_$;

--
-- Name: touch_character_from_child(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_character_from_child() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE v_character_id text;
BEGIN
  IF current_setting('app.character_compat_sync', true) = 'on' THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  v_character_id := coalesce(NEW.character_id, OLD.character_id);
  UPDATE public.characters c
  SET updated_at = greatest(
    clock_timestamp() AT TIME ZONE 'UTC',
    coalesce(c.updated_at, clock_timestamp() AT TIME ZONE 'UTC')
      + interval '1 millisecond'
  )
  WHERE c.id = v_character_id;
  RETURN coalesce(NEW, OLD);
END;
$$;

--
-- Name: touch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;

--
-- Name: admin_role_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_role_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_id text NOT NULL,
    target_id text NOT NULL,
    old_role text,
    new_role text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: campaign_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.campaign_members (
    campaign_id text NOT NULL,
    user_id text NOT NULL
);

--
-- Name: campaign_rolls; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.campaign_rolls (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    campaign_id text NOT NULL,
    data jsonb NOT NULL,
    created_at timestamp(3) without time zone,
    character_id text,
    user_id text,
    type text,
    title text
);

--
-- Name: campaigns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.campaigns (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    owner_id text NOT NULL,
    name text NOT NULL,
    description text,
    invite_code text NOT NULL,
    characters jsonb NOT NULL,
    owner_username text,
    created_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone
);

--
-- Name: character_ability_components; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_ability_components (
    character_id text NOT NULL,
    component_kind text NOT NULL,
    strength integer,
    vitality integer,
    agility integer,
    acuity integer,
    intelligence integer,
    charisma integer,
    CONSTRAINT character_ability_components_component_kind_check CHECK ((component_kind = ANY (ARRAY['base'::text, 'ancestry'::text])))
);

--
-- Name: character_affiliations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_affiliations (
    character_id text NOT NULL,
    affiliation_kind text NOT NULL,
    "position" integer NOT NULL,
    name text NOT NULL,
    CONSTRAINT character_affiliations_affiliation_kind_check CHECK ((affiliation_kind = ANY (ARRAY['ally'::text, 'organization'::text]))),
    CONSTRAINT character_affiliations_position_check CHECK (("position" > 0))
);

--
-- Name: character_archetype_choices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_archetype_choices (
    character_id text NOT NULL,
    milestone_level integer NOT NULL,
    choice text NOT NULL,
    CONSTRAINT character_archetype_choices_choice_check CHECK ((choice = ANY (ARRAY['innate'::text, 'feat'::text]))),
    CONSTRAINT character_archetype_choices_milestone_level_check CHECK ((milestone_level > 0))
);

--
-- Name: character_conditions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_conditions (
    character_id text NOT NULL,
    "position" integer NOT NULL,
    name text NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    decaying boolean DEFAULT false NOT NULL,
    description text,
    CONSTRAINT character_conditions_position_check CHECK (("position" > 0))
);

--
-- Name: character_feats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_feats (
    character_id text NOT NULL,
    feat_kind text NOT NULL,
    "position" integer NOT NULL,
    feat_id text,
    source_id text,
    name_snapshot text,
    description_snapshot text,
    current_uses integer,
    custom_name text,
    note text,
    CONSTRAINT character_feats_feat_kind_check CHECK ((feat_kind = ANY (ARRAY['character'::text, 'archetype'::text]))),
    CONSTRAINT character_feats_position_check CHECK (("position" > 0))
);

--
-- Name: character_library_section_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_library_section_preferences (
    character_id text NOT NULL,
    section_id text NOT NULL,
    visible boolean NOT NULL,
    CONSTRAINT character_library_section_preferences_section_id_check CHECK ((section_id = ANY (ARRAY['stateFeats'::text, 'weapons'::text, 'shields'::text, 'armor'::text])))
);

--
-- Name: character_named_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_named_notes (
    character_id text NOT NULL,
    "position" integer NOT NULL,
    note_id text,
    name text NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    hidden boolean,
    CONSTRAINT character_named_notes_position_check CHECK (("position" > 0))
);

--
-- Name: character_note_section_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_note_section_preferences (
    character_id text NOT NULL,
    section_id text NOT NULL,
    "position" integer,
    visible boolean,
    CONSTRAINT character_note_section_preferences_position_check CHECK (("position" > 0)),
    CONSTRAINT character_note_section_preferences_section_id_check CHECK ((section_id = ANY (ARRAY['physical'::text, 'appearance'::text, 'backstory'::text, 'archetypeDesc'::text, 'generalNotes'::text, 'customNotes'::text])))
);

--
-- Name: character_powers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_powers (
    character_id text NOT NULL,
    "position" integer NOT NULL,
    source_kind text NOT NULL,
    source_id text,
    name_snapshot text,
    official_power_id text,
    user_power_id text,
    innate boolean DEFAULT false NOT NULL,
    selected_variant_id text,
    CONSTRAINT character_powers_check CHECK ((num_nonnulls(official_power_id, user_power_id) <= 1)),
    CONSTRAINT character_powers_position_check CHECK (("position" > 0)),
    CONSTRAINT character_powers_source_kind_check CHECK ((source_kind = ANY (ARRAY['official'::text, 'user'::text, 'unresolved'::text])))
);

--
-- Name: character_proficiencies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_proficiencies (
    character_id text NOT NULL,
    "position" integer NOT NULL,
    kind text NOT NULL,
    source_id text,
    ref_id text,
    name text NOT NULL,
    part_id text,
    property_id text,
    damage_type text,
    op_1_level integer,
    op_2_level integer,
    op_3_level integer,
    base_tp numeric,
    op_1_tp numeric,
    op_2_tp numeric,
    op_3_tp numeric,
    custom boolean DEFAULT false NOT NULL,
    CONSTRAINT character_proficiencies_check CHECK ((num_nonnulls(part_id, property_id) <= 1)),
    CONSTRAINT character_proficiencies_kind_check CHECK ((kind = ANY (ARRAY['power_part'::text, 'technique_part'::text, 'item_property'::text, 'custom'::text]))),
    CONSTRAINT character_proficiencies_position_check CHECK (("position" > 0))
);

--
-- Name: character_skills; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_skills (
    character_id text NOT NULL,
    "position" integer NOT NULL,
    skill_id text,
    source_id text,
    name_snapshot text,
    category_snapshot text,
    base_skill_snapshot text,
    selection_present boolean DEFAULT true NOT NULL,
    skill_val integer DEFAULT 0 NOT NULL,
    proficient boolean DEFAULT false NOT NULL,
    selected_ability text,
    selected_base_skill_source_id text,
    selected_base_skill_id text,
    species_selected boolean DEFAULT false NOT NULL,
    species_selection_position smallint,
    temp_delta integer,
    CONSTRAINT character_skills_position_check CHECK (("position" > 0))
);

--
-- Name: character_species; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_species (
    character_id text NOT NULL,
    "position" smallint NOT NULL,
    source_kind text NOT NULL,
    source_id text,
    name_snapshot text,
    codex_species_id text,
    user_species_id text,
    CONSTRAINT character_species_check CHECK ((num_nonnulls(codex_species_id, user_species_id) <= 1)),
    CONSTRAINT character_species_position_check CHECK (("position" = ANY (ARRAY[1, 2]))),
    CONSTRAINT character_species_source_kind_check CHECK ((source_kind = ANY (ARRAY['codex'::text, 'user'::text, 'unresolved'::text])))
);

--
-- Name: character_techniques; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_techniques (
    character_id text NOT NULL,
    "position" integer NOT NULL,
    source_kind text NOT NULL,
    source_id text,
    name_snapshot text,
    official_technique_id text,
    user_technique_id text,
    official_empowered_id text,
    user_empowered_id text,
    CONSTRAINT character_techniques_check CHECK ((num_nonnulls(official_technique_id, user_technique_id, official_empowered_id, user_empowered_id) <= 1)),
    CONSTRAINT character_techniques_position_check CHECK (("position" > 0)),
    CONSTRAINT character_techniques_source_kind_check CHECK ((source_kind = ANY (ARRAY['official'::text, 'user'::text, 'official_empowered'::text, 'user_empowered'::text, 'unresolved'::text])))
);

--
-- Name: character_temp_modifiers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_temp_modifiers (
    character_id text NOT NULL,
    speed integer,
    evasion integer,
    damage_reduction integer,
    critical_range integer,
    terminal integer,
    ability_strength integer,
    ability_vitality integer,
    ability_agility integer,
    ability_acuity integer,
    ability_intelligence integer,
    ability_charisma integer,
    defense_might integer,
    defense_fortitude integer,
    defense_reflex integer,
    defense_discernment integer,
    defense_mental_fortitude integer,
    defense_resolve integer,
    apply_ability_to_resource_maxima boolean
);

--
-- Name: character_traits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_traits (
    character_id text NOT NULL,
    "position" integer NOT NULL,
    selection_role text NOT NULL,
    species_position smallint,
    trait_id text,
    source_id text,
    name_snapshot text,
    option_parent_trait_id text,
    option_parent_source_id text,
    current_uses integer,
    custom_name text,
    note text,
    CONSTRAINT character_traits_position_check CHECK (("position" > 0)),
    CONSTRAINT character_traits_selection_role_check CHECK ((selection_role = ANY (ARRAY['ancestry'::text, 'flaw'::text, 'characteristic'::text, 'species'::text, 'choice'::text, 'owned'::text, 'uses'::text, 'customization'::text]))),
    CONSTRAINT character_traits_species_position_check CHECK (((species_position IS NULL) OR (species_position = ANY (ARRAY[1, 2]))))
);

--
-- Name: characters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.characters (
    id text NOT NULL,
    user_id text NOT NULL,
    created_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone,
    name text,
    level integer,
    archetype_name text,
    ancestry_name text,
    status text,
    visibility text DEFAULT 'private'::text NOT NULL,
    client_request_id uuid,
    experience integer,
    portrait text,
    gender text,
    description text,
    notes text,
    backstory text,
    appearance text,
    archetype_desc text,
    age text,
    height numeric,
    weight numeric,
    currency numeric,
    health_points integer,
    energy_points integer,
    innate_energy integer,
    training_points_spent numeric,
    current_health integer,
    current_energy integer,
    action_points integer,
    state_uses_current integer,
    unarmed_prowess integer,
    speed_base integer,
    evasion_base integer,
    pow_prof integer,
    mart_prof integer,
    pow_abil text,
    mart_abil text,
    archetype_category text,
    archetype_source_id text,
    archetype_id text,
    archetype_path_id_snapshot text,
    archetype_path_id text,
    ancestry_mixed boolean,
    ancestry_id_snapshot text,
    ancestry_name_snapshot text,
    ancestry_size text,
    ancestry_speed integer,
    ancestry_selected_size text,
    ancestry_flaw_species_source_id text,
    ancestry_mixed_height numeric,
    ancestry_mixed_weight numeric,
    ancestry_mixed_adulthood numeric,
    ancestry_mixed_max_age numeric,
    speed_display_unit text,
    library_powers_visible boolean,
    library_techniques_visible boolean,
    library_inventory_visible boolean,
    library_feats_visible boolean,
    library_proficiencies_visible boolean,
    library_notes_visible boolean,
    last_played_at timestamp(3) without time zone,
    ability_strength integer,
    ability_vitality integer,
    ability_agility integer,
    ability_acuity integer,
    ability_intelligence integer,
    ability_charisma integer,
    defense_might integer,
    defense_fortitude integer,
    defense_reflex integer,
    defense_discernment integer,
    defense_mental_fortitude integer,
    defense_resolve integer,
    CONSTRAINT characters_visibility_check CHECK ((visibility = ANY (ARRAY['private'::text, 'campaign'::text, 'public'::text])))
);

--
-- Name: COLUMN characters.client_request_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.characters.client_request_id IS 'Client-generated idempotency key for POST /api/characters (TASK-738). Null for rows created before the key existed or by callers that omit it.';

--
-- Name: codex_archetype_levels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_archetype_levels (
    id bigint NOT NULL,
    archetype_id text NOT NULL,
    level integer NOT NULL,
    feats text,
    skills text,
    powers text,
    techniques text,
    armaments text,
    equipment text,
    remove_feats text,
    remove_powers text,
    remove_techniques text,
    remove_armaments text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT codex_archetype_levels_level_check CHECK ((level >= 2))
);

--
-- Name: codex_archetype_levels_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.codex_archetype_levels_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: codex_archetype_levels_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.codex_archetype_levels_id_seq OWNED BY public.codex_archetype_levels.id;

--
-- Name: codex_archetypes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_archetypes (
    id text NOT NULL,
    name text,
    type text,
    description text,
    archetype_ability text,
    secondary_ability text,
    power_prof_start integer,
    martial_prof_start integer,
    power_prof_level5 integer,
    martial_prof_level5 integer,
    path_data jsonb,
    level1_feats text,
    level1_skills text,
    level1_powers text,
    level1_techniques text,
    level1_armaments text,
    level1_equipment text,
    level1_remove_feats text,
    level1_remove_powers text,
    level1_remove_techniques text,
    level1_remove_armaments text,
    level1_notes text,
    level1_recommend_unarmed_prowess boolean DEFAULT false NOT NULL,
    level1_guidance_groups jsonb,
    level1_recommended_abilities jsonb,
    level1_loadouts jsonb,
    level1_innate_powers text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text,
    sources text[] DEFAULT ARRAY['Core'::text] NOT NULL
);

--
-- Name: COLUMN codex_archetypes.level1_guidance_groups; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_archetypes.level1_guidance_groups IS 'JSON array of Layer 1 build-goal groups (feats/powers/techniques/armaments/equipment + why copy).';

--
-- Name: COLUMN codex_archetypes.level1_recommended_abilities; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_archetypes.level1_recommended_abilities IS 'JSON object: ability name -> value for one-click apply in guided creator (e.g. {"strength":3,"vitality":2}).';

--
-- Name: COLUMN codex_archetypes.level1_loadouts; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_archetypes.level1_loadouts IS 'JSON array of loadout objects { id, title, why, armaments[], armor[], equipment[] } for guided equipment step.';

--
-- Name: COLUMN codex_archetypes.level1_innate_powers; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_archetypes.level1_innate_powers IS 'CSV of official power ids recommended as Innate Powers at Level 1 (guided creator). Distinct from level1_powers.';

--
-- Name: COLUMN codex_archetypes.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_archetypes.source IS 'Rules product this entry belongs to (for example Core Rules or an expansion). Null until an admin sets it.';

--
-- Name: COLUMN codex_archetypes.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_archetypes.sources IS 'Content packs this entry belongs to. Display names, one or more. Default {Core}.';

--
-- Name: codex_change_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_change_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    entity_type text NOT NULL,
    entity_id text NOT NULL,
    operation text NOT NULL,
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    changed_by_user_id uuid NOT NULL,
    before_data jsonb,
    after_data jsonb,
    changed_fields jsonb,
    CONSTRAINT codex_change_logs_operation_check CHECK ((operation = ANY (ARRAY['create'::text, 'update'::text, 'delete'::text])))
);

--
-- Name: codex_creature_feats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_creature_feats (
    id text NOT NULL,
    name text,
    description text,
    feat_points numeric,
    feat_lvl integer,
    lvl_req integer,
    mechanic boolean,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text,
    sources text[] DEFAULT ARRAY['Core'::text] NOT NULL,
    base_feat_id text,
    category text
);

--
-- Name: COLUMN codex_creature_feats.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_creature_feats.source IS 'Rules product this entry belongs to (for example Core Rules or an expansion). Null until an admin sets it.';

--
-- Name: COLUMN codex_creature_feats.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_creature_feats.sources IS 'Content packs this entry belongs to. Display names, one or more. Default {Core}.';

--
-- Name: COLUMN codex_creature_feats.base_feat_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_creature_feats.base_feat_id IS 'Level-1 creature feat id in this family. NULL on level-1 rows. Mirrors codex_feats.base_feat_id.';

--
-- Name: COLUMN codex_creature_feats.category; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_creature_feats.category IS 'Stored group label, same kind of field as codex_feats.category. Empty means no group.';

--
-- Name: codex_equipment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_equipment (
    id text NOT NULL,
    name text,
    description text,
    category text,
    currency numeric,
    rarity text,
    image_id uuid,
    image_url text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text,
    sources text[] DEFAULT ARRAY['Core'::text] NOT NULL
);

--
-- Name: COLUMN codex_equipment.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_equipment.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN codex_equipment.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_equipment.image_url IS 'Denormalized public URL cache synced when the bank master is replaced. Fallback until TASK-498 backfill.';

--
-- Name: COLUMN codex_equipment.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_equipment.source IS 'Rules product this entry belongs to (for example Core Rules or an expansion). Null until an admin sets it.';

--
-- Name: COLUMN codex_equipment.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_equipment.sources IS 'Content packs this entry belongs to. Display names, one or more. Default {Core}.';

--
-- Name: codex_feats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_feats (
    id text NOT NULL,
    name text,
    description text,
    req_desc text,
    ability_req text,
    abil_req_val text,
    skill_req text,
    skill_req_val text,
    feat_cat_req text,
    pow_abil_req integer,
    mart_abil_req integer,
    pow_prof_req integer,
    mart_prof_req integer,
    speed_req integer,
    feat_lvl integer,
    lvl_req integer,
    uses_per_rec integer,
    rec_period text,
    category text,
    ability text,
    tags text,
    char_feat boolean,
    state_feat boolean,
    base_feat_id text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text,
    sources text[] DEFAULT ARRAY['Core'::text] NOT NULL
);

--
-- Name: COLUMN codex_feats.base_feat_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_feats.base_feat_id IS 'Id of the level-1 feat. NULL for level-1; set for feat_lvl >= 2. Used to group leveled feats and validate prerequisites.';

--
-- Name: COLUMN codex_feats.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_feats.source IS 'Rules product this entry belongs to (for example Core Rules or an expansion). Null until an admin sets it.';

--
-- Name: COLUMN codex_feats.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_feats.sources IS 'Content packs this entry belongs to. Display names, one or more. Default {Core}.';

--
-- Name: codex_parts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_parts (
    id text NOT NULL,
    name text,
    description text,
    category text,
    base_en numeric,
    base_tp numeric,
    op_1_desc text,
    op_1_en numeric,
    op_1_tp numeric,
    op_2_desc text,
    op_2_en numeric,
    op_2_tp numeric,
    op_3_desc text,
    op_3_en numeric,
    op_3_tp numeric,
    type text,
    mechanic boolean,
    percentage boolean,
    duration boolean,
    defense text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text,
    sources text[] DEFAULT ARRAY['Core'::text] NOT NULL
);

--
-- Name: COLUMN codex_parts.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_parts.source IS 'Rules product this entry belongs to (for example Core Rules or an expansion). Null until an admin sets it.';

--
-- Name: COLUMN codex_parts.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_parts.sources IS 'Content packs this entry belongs to. Display names, one or more. Default {Core}.';

--
-- Name: codex_properties; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_properties (
    id text NOT NULL,
    name text,
    description text,
    base_ip numeric,
    base_tp numeric,
    base_c numeric,
    op_1_desc text,
    op_1_ip numeric,
    op_1_tp numeric,
    op_1_c numeric,
    type text,
    mechanic boolean,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text,
    sources text[] DEFAULT ARRAY['Core'::text] NOT NULL
);

--
-- Name: COLUMN codex_properties.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_properties.source IS 'Rules product this entry belongs to (for example Core Rules or an expansion). Null until an admin sets it.';

--
-- Name: COLUMN codex_properties.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_properties.sources IS 'Content packs this entry belongs to. Display names, one or more. Default {Core}.';

--
-- Name: codex_retired_ids; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_retired_ids (
    entity_type text NOT NULL,
    id text NOT NULL,
    retired_at timestamp with time zone DEFAULT now() NOT NULL,
    retired_by text
);

--
-- Name: TABLE codex_retired_ids; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.codex_retired_ids IS 'Tombstones for deleted codex/official entity ids. Id allocation must never reuse an id present here. Service-role access only (RLS enabled, no policies).';

--
-- Name: codex_skills; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_skills (
    id text NOT NULL,
    name text,
    description text,
    ability text,
    base_skill text,
    success_desc text,
    failure_desc text,
    ds_calc text,
    craft_failure_desc text,
    craft_success_desc text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text,
    sources text[] DEFAULT ARRAY['Core'::text] NOT NULL
);

--
-- Name: COLUMN codex_skills.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_skills.source IS 'Rules product this entry belongs to (for example Core Rules or an expansion). Null until an admin sets it.';

--
-- Name: COLUMN codex_skills.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_skills.sources IS 'Content packs this entry belongs to. Display names, one or more. Default {Core}.';

--
-- Name: codex_species; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_species (
    id text NOT NULL,
    name text,
    description text,
    type text,
    sizes text,
    skills text,
    species_traits text,
    ancestry_traits text,
    flaws text,
    characteristics text,
    ave_hgt_cm numeric,
    ave_wgt_kg numeric,
    adulthood_lifespan text,
    languages text,
    is_starter boolean DEFAULT false NOT NULL,
    image_url text,
    image_id uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    catalog_listing text DEFAULT 'listed'::text NOT NULL,
    source text,
    sources text[] DEFAULT ARRAY['Core'::text] NOT NULL,
    CONSTRAINT codex_species_catalog_listing_check CHECK ((catalog_listing = ANY (ARRAY['listed'::text, 'unlisted'::text])))
);

--
-- Name: COLUMN codex_species.is_starter; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_species.is_starter IS 'When true, species appears in the guided creator Layer 1 starter set.';

--
-- Name: COLUMN codex_species.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_species.image_url IS 'Denormalized public URL cache synced when the bank master is replaced. Fallback until TASK-498 backfill.';

--
-- Name: COLUMN codex_species.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_species.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN codex_species.catalog_listing; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_species.catalog_listing IS 'listed = Public library catalogs; unlisted = Admin library (not in player catalogs; still readable by id).';

--
-- Name: COLUMN codex_species.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_species.source IS 'Rules product this entry belongs to (for example Core Rules or an expansion). Null until an admin sets it.';

--
-- Name: COLUMN codex_species.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_species.sources IS 'Content packs this entry belongs to. Display names, one or more. Default {Core}.';

--
-- Name: codex_traits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codex_traits (
    id text NOT NULL,
    name text,
    description text,
    uses_per_rec integer,
    rec_period text,
    flaw boolean,
    characteristic boolean,
    option_trait_ids text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text,
    sources text[] DEFAULT ARRAY['Core'::text] NOT NULL
);

--
-- Name: COLUMN codex_traits.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_traits.source IS 'Rules product this entry belongs to (for example Core Rules or an expansion). Null until an admin sets it.';

--
-- Name: COLUMN codex_traits.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.codex_traits.sources IS 'Content packs this entry belongs to. Display names, one or more. Default {Core}.';

--
-- Name: core_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.core_rules (
    id text NOT NULL,
    data jsonb NOT NULL,
    updated_at timestamp(3) without time zone
);

--
-- Name: crafting_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crafting_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id text NOT NULL,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    status text DEFAULT 'planned'::text NOT NULL,
    item_name text,
    currency_cost numeric,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);

--
-- Name: encounters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.encounters (
    id text NOT NULL,
    user_id text NOT NULL,
    data jsonb NOT NULL,
    created_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone,
    name text,
    type text,
    status text
);

--
-- Name: official_creatures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.official_creatures (
    id text NOT NULL,
    name text,
    description text,
    level integer,
    type text,
    size text,
    hit_points integer,
    energy_points integer,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    payload jsonb DEFAULT '{}'::jsonb,
    image_id uuid,
    image_url text,
    catalog_listing text DEFAULT 'listed'::text NOT NULL,
    CONSTRAINT official_creatures_catalog_listing_check CHECK ((catalog_listing = ANY (ARRAY['listed'::text, 'unlisted'::text])))
);

--
-- Name: COLUMN official_creatures.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_creatures.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN official_creatures.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_creatures.image_url IS 'Denormalized public URL cache synced when the bank master is replaced. Fallback until TASK-498 backfill.';

--
-- Name: COLUMN official_creatures.catalog_listing; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_creatures.catalog_listing IS 'listed = Public library catalogs; unlisted = Admin library (not in player catalogs; still readable by id).';

--
-- Name: official_empowered_techniques; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.official_empowered_techniques (
    id text NOT NULL,
    name text,
    description text,
    action_type text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    range_steps integer,
    duration_type text,
    duration_value integer,
    damage jsonb DEFAULT '[]'::jsonb NOT NULL,
    image_id uuid,
    image_url text,
    catalog_listing text DEFAULT 'listed'::text NOT NULL,
    CONSTRAINT official_empowered_techniques_catalog_listing_check CHECK ((catalog_listing = ANY (ARRAY['listed'::text, 'unlisted'::text])))
);

--
-- Name: COLUMN official_empowered_techniques.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_empowered_techniques.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN official_empowered_techniques.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_empowered_techniques.image_url IS 'Denormalized public URL cache synced when the bank master is replaced. Fallback until TASK-498 backfill.';

--
-- Name: COLUMN official_empowered_techniques.catalog_listing; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_empowered_techniques.catalog_listing IS 'listed = Public library catalogs; unlisted = Admin library (not in player catalogs; still readable by id).';

--
-- Name: official_enhanced_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.official_enhanced_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    description text,
    currency_cost numeric(12,2) NOT NULL,
    rarity text NOT NULL,
    base_item_source text NOT NULL,
    base_item_id text,
    base_item_name text NOT NULL,
    base_item_description text,
    power_source text NOT NULL,
    power_id text NOT NULL,
    power_name text NOT NULL,
    uses_type text NOT NULL,
    uses_count integer,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    catalog_listing text DEFAULT 'listed'::text NOT NULL,
    CONSTRAINT official_enhanced_items_catalog_listing_check CHECK ((catalog_listing = ANY (ARRAY['listed'::text, 'unlisted'::text])))
);

--
-- Name: COLUMN official_enhanced_items.catalog_listing; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_enhanced_items.catalog_listing IS 'listed = Public library catalogs; unlisted = Admin library (not in player catalogs; still readable by id).';

--
-- Name: official_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.official_items (
    id text NOT NULL,
    name text,
    description text,
    type text,
    rarity text,
    armor_value integer,
    damage_reduction integer,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    payload jsonb DEFAULT '{}'::jsonb,
    range_steps integer,
    is_two_handed boolean,
    ability_requirement jsonb,
    costs jsonb,
    damage jsonb DEFAULT '[]'::jsonb NOT NULL,
    properties jsonb DEFAULT '[]'::jsonb NOT NULL,
    agility_reduction integer,
    critical_range_increase integer,
    shield_dr jsonb,
    shield_damage jsonb,
    image_url text,
    image_id uuid,
    catalog_listing text DEFAULT 'listed'::text NOT NULL,
    CONSTRAINT official_items_catalog_listing_check CHECK ((catalog_listing = ANY (ARRAY['listed'::text, 'unlisted'::text])))
);

--
-- Name: COLUMN official_items.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_items.image_url IS 'Denormalized public URL cache synced when the bank master is replaced. Fallback until TASK-498 backfill.';

--
-- Name: COLUMN official_items.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_items.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN official_items.catalog_listing; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_items.catalog_listing IS 'listed = Public library catalogs; unlisted = Admin library (not in player catalogs; still readable by id).';

--
-- Name: official_powers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.official_powers (
    id text NOT NULL,
    name text,
    description text,
    action_type text,
    is_reaction boolean DEFAULT false,
    innate boolean DEFAULT false,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    payload jsonb DEFAULT '{}'::jsonb,
    range_steps integer,
    duration_type text,
    duration_value integer,
    area_type text,
    area_level integer,
    damage jsonb DEFAULT '[]'::jsonb,
    image_id uuid,
    image_url text,
    catalog_listing text DEFAULT 'listed'::text NOT NULL,
    CONSTRAINT official_powers_catalog_listing_check CHECK ((catalog_listing = ANY (ARRAY['listed'::text, 'unlisted'::text])))
);

--
-- Name: COLUMN official_powers.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_powers.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN official_powers.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_powers.image_url IS 'Denormalized public URL cache synced when the bank master is replaced. Fallback until TASK-498 backfill.';

--
-- Name: COLUMN official_powers.catalog_listing; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_powers.catalog_listing IS 'listed = Public library catalogs; unlisted = Admin library (not in player catalogs; still readable by id).';

--
-- Name: official_techniques; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.official_techniques (
    id text NOT NULL,
    name text,
    description text,
    action_type text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    payload jsonb DEFAULT '{}'::jsonb,
    range_steps integer,
    duration_type text,
    duration_value integer,
    damage jsonb DEFAULT '[]'::jsonb NOT NULL,
    image_id uuid,
    image_url text,
    catalog_listing text DEFAULT 'listed'::text NOT NULL,
    CONSTRAINT official_techniques_catalog_listing_check CHECK ((catalog_listing = ANY (ARRAY['listed'::text, 'unlisted'::text])))
);

--
-- Name: COLUMN official_techniques.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_techniques.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN official_techniques.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_techniques.image_url IS 'Denormalized public URL cache synced when the bank master is replaced. Fallback until TASK-498 backfill.';

--
-- Name: COLUMN official_techniques.catalog_listing; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.official_techniques.catalog_listing IS 'listed = Public library catalogs; unlisted = Admin library (not in player catalogs; still readable by id).';

--
-- Name: realms_image_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.realms_image_categories (
    image_id uuid NOT NULL,
    category public.realms_image_category NOT NULL
);

--
-- Name: TABLE realms_image_categories; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.realms_image_categories IS 'Multi category tags for Realms Image Library assets. Empowered pickers filter power OR technique.';

--
-- Name: realms_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.realms_images (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    storage_path text NOT NULL,
    public_url text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid
);

--
-- Name: TABLE realms_images; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.realms_images IS 'Realms Image Library master assets (ADR-0003). One Storage object per row; consumers reference via image_id.';

--
-- Name: COLUMN realms_images.storage_path; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.realms_images.storage_path IS 'Path within codex-art bucket, typically library/{id}.{ext}. Not entity-tied.';

--
-- Name: COLUMN realms_images.public_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.realms_images.public_url IS 'Public CDN URL for the Storage object. Cache-busted on replace by API.';

--
-- Name: role_policies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_policies (
    role public."UserRole" NOT NULL,
    max_campaigns integer NOT NULL,
    max_players_per_campaign integer NOT NULL,
    max_characters integer NOT NULL,
    max_custom_powers integer NOT NULL,
    max_custom_techniques integer NOT NULL,
    max_custom_armaments integer NOT NULL,
    max_custom_creatures integer NOT NULL,
    permissions jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid
);

--
-- Name: user_creatures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_creatures (
    id text NOT NULL,
    user_id text NOT NULL,
    created_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone,
    name text,
    description text,
    level integer,
    type text,
    size text,
    hit_points integer,
    energy_points integer,
    payload jsonb DEFAULT '{}'::jsonb,
    image_id uuid,
    image_url text
);

--
-- Name: COLUMN user_creatures.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_creatures.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN user_creatures.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_creatures.image_url IS 'Denormalized public URL cache synced when the bank master is replaced.';

--
-- Name: user_empowered_techniques; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_empowered_techniques (
    id text NOT NULL,
    user_id text NOT NULL,
    name text,
    description text,
    action_type text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    range_steps integer,
    duration_type text,
    duration_value integer,
    damage jsonb DEFAULT '[]'::jsonb NOT NULL,
    image_id uuid,
    image_url text
);

--
-- Name: COLUMN user_empowered_techniques.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_empowered_techniques.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN user_empowered_techniques.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_empowered_techniques.image_url IS 'Denormalized public URL cache synced when the bank master is replaced.';

--
-- Name: user_enhanced_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_enhanced_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id text NOT NULL,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    name text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);

--
-- Name: user_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_items (
    id text NOT NULL,
    user_id text NOT NULL,
    created_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone,
    name text,
    description text,
    type text,
    rarity text,
    armor_value integer,
    damage_reduction integer,
    payload jsonb DEFAULT '{}'::jsonb,
    range_steps integer,
    is_two_handed boolean,
    ability_requirement jsonb,
    costs jsonb,
    damage jsonb DEFAULT '[]'::jsonb NOT NULL,
    properties jsonb DEFAULT '[]'::jsonb NOT NULL,
    agility_reduction integer,
    critical_range_increase integer,
    shield_dr jsonb,
    shield_damage jsonb,
    image_id uuid,
    image_url text
);

--
-- Name: COLUMN user_items.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_items.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN user_items.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_items.image_url IS 'Denormalized public URL cache synced when the bank master is replaced.';

--
-- Name: user_powers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_powers (
    id text NOT NULL,
    user_id text NOT NULL,
    created_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone,
    name text,
    description text,
    action_type text,
    is_reaction boolean DEFAULT false,
    innate boolean DEFAULT false,
    payload jsonb DEFAULT '{}'::jsonb,
    range_steps integer,
    duration_type text,
    duration_value integer,
    area_type text,
    area_level integer,
    damage jsonb DEFAULT '[]'::jsonb NOT NULL,
    image_id uuid,
    image_url text
);

--
-- Name: COLUMN user_powers.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_powers.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN user_powers.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_powers.image_url IS 'Denormalized public URL cache synced when the bank master is replaced.';

--
-- Name: user_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_profiles (
    id text NOT NULL,
    email text,
    display_name text,
    username text,
    photo_url text,
    last_username_change timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT now() NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT now() NOT NULL,
    role public."UserRole" DEFAULT 'new_player'::public."UserRole" NOT NULL,
    username_display text
);

--
-- Name: user_species; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_species (
    id text NOT NULL,
    user_id text NOT NULL,
    created_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone,
    name text,
    description text,
    type text,
    sizes text,
    skills text,
    species_traits text,
    ancestry_traits text,
    flaws text,
    characteristics text,
    ave_hgt_cm numeric,
    ave_wgt_kg numeric,
    adulthood_lifespan text,
    languages text,
    payload jsonb DEFAULT '{}'::jsonb,
    image_id uuid,
    image_url text
);

--
-- Name: COLUMN user_species.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_species.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN user_species.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_species.image_url IS 'Denormalized public URL cache synced when the bank master is replaced.';

--
-- Name: user_techniques; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_techniques (
    id text NOT NULL,
    user_id text NOT NULL,
    created_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone,
    name text,
    description text,
    action_type text,
    payload jsonb DEFAULT '{}'::jsonb,
    range_steps integer,
    duration_type text,
    duration_value integer,
    damage jsonb DEFAULT '[]'::jsonb NOT NULL,
    image_id uuid,
    image_url text
);

--
-- Name: COLUMN user_techniques.image_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_techniques.image_id IS 'FK → realms_images.id (ADR-0003). Source of truth for card art; image_url is optional denormalized cache.';

--
-- Name: COLUMN user_techniques.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.user_techniques.image_url IS 'Denormalized public URL cache synced when the bank master is replaced.';

--
-- Name: usernames; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usernames (
    username text NOT NULL,
    user_id text NOT NULL
);

--
-- Name: vtt_actions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vtt_actions (
    id text NOT NULL,
    scene_id text NOT NULL,
    user_id text NOT NULL,
    type text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    token_id text,
    from_x numeric,
    from_y numeric,
    to_x numeric NOT NULL,
    to_y numeric NOT NULL,
    message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vtt_actions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'dismissed'::text]))),
    CONSTRAINT vtt_actions_type_check CHECK ((type = ANY (ARRAY['ping'::text, 'move-request'::text])))
);

--
-- Name: vtt_scenes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vtt_scenes (
    id text NOT NULL,
    campaign_id text NOT NULL,
    encounter_id text,
    name text DEFAULT 'Tabletop Scene'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    map jsonb,
    grid jsonb DEFAULT '{"snap": true, "color": "#94a3b8", "enabled": true, "offsetX": 0, "offsetY": 0, "opacity": 0.45, "cellSize": 70}'::jsonb NOT NULL,
    fog jsonb DEFAULT '{"enabled": false, "regions": []}'::jsonb NOT NULL,
    settings jsonb DEFAULT '{"showEnemyResources": false}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: vtt_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vtt_tokens (
    id text NOT NULL,
    scene_id text NOT NULL,
    combatant_id text,
    name text NOT NULL,
    label text DEFAULT '?'::text NOT NULL,
    x numeric DEFAULT 0 NOT NULL,
    y numeric DEFAULT 0 NOT NULL,
    size numeric DEFAULT 56 NOT NULL,
    color text DEFAULT '#64748b'::text NOT NULL,
    image_url text,
    visible boolean DEFAULT true NOT NULL,
    locked boolean DEFAULT false NOT NULL,
    combatant_type text DEFAULT 'enemy'::text NOT NULL,
    source_type text,
    source_id text,
    source_user_id text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: codex_archetype_levels id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_archetype_levels ALTER COLUMN id SET DEFAULT nextval('public.codex_archetype_levels_id_seq'::regclass);

--
-- Name: admin_role_audit admin_role_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_role_audit
    ADD CONSTRAINT admin_role_audit_pkey PRIMARY KEY (id);

--
-- Name: campaign_members campaign_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.campaign_members
    ADD CONSTRAINT campaign_members_pkey PRIMARY KEY (campaign_id, user_id);

--
-- Name: campaign_rolls campaign_rolls_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.campaign_rolls
    ADD CONSTRAINT campaign_rolls_pkey PRIMARY KEY (id);

--
-- Name: campaigns campaigns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.campaigns
    ADD CONSTRAINT campaigns_pkey PRIMARY KEY (id);

--
-- Name: character_ability_components character_ability_components_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_ability_components
    ADD CONSTRAINT character_ability_components_pkey PRIMARY KEY (character_id, component_kind);

--
-- Name: character_affiliations character_affiliations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_affiliations
    ADD CONSTRAINT character_affiliations_pkey PRIMARY KEY (character_id, affiliation_kind, "position");

--
-- Name: character_archetype_choices character_archetype_choices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_archetype_choices
    ADD CONSTRAINT character_archetype_choices_pkey PRIMARY KEY (character_id, milestone_level);

--
-- Name: character_conditions character_conditions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_conditions
    ADD CONSTRAINT character_conditions_pkey PRIMARY KEY (character_id, "position");

--
-- Name: character_feats character_feats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_feats
    ADD CONSTRAINT character_feats_pkey PRIMARY KEY (character_id, feat_kind, "position");

--
-- Name: character_inventory character_inventory_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_inventory
    ADD CONSTRAINT character_inventory_pkey PRIMARY KEY (character_id, category, "position");

--
-- Name: character_library_section_preferences character_library_section_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_library_section_preferences
    ADD CONSTRAINT character_library_section_preferences_pkey PRIMARY KEY (character_id, section_id);

--
-- Name: character_named_notes character_named_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_named_notes
    ADD CONSTRAINT character_named_notes_pkey PRIMARY KEY (character_id, "position");

--
-- Name: character_note_section_preferences character_note_section_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_note_section_preferences
    ADD CONSTRAINT character_note_section_preferences_pkey PRIMARY KEY (character_id, section_id);

--
-- Name: character_powers character_powers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_powers
    ADD CONSTRAINT character_powers_pkey PRIMARY KEY (character_id, "position");

--
-- Name: character_proficiencies character_proficiencies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_proficiencies
    ADD CONSTRAINT character_proficiencies_pkey PRIMARY KEY (character_id, "position");

--
-- Name: character_skills character_skills_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_skills
    ADD CONSTRAINT character_skills_pkey PRIMARY KEY (character_id, "position");

--
-- Name: character_species character_species_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_species
    ADD CONSTRAINT character_species_pkey PRIMARY KEY (character_id, "position");

--
-- Name: character_techniques character_techniques_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_techniques
    ADD CONSTRAINT character_techniques_pkey PRIMARY KEY (character_id, "position");

--
-- Name: character_temp_modifiers character_temp_modifiers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_temp_modifiers
    ADD CONSTRAINT character_temp_modifiers_pkey PRIMARY KEY (character_id);

--
-- Name: character_traits character_traits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_traits
    ADD CONSTRAINT character_traits_pkey PRIMARY KEY (character_id, "position");

--
-- Name: characters characters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.characters
    ADD CONSTRAINT characters_pkey PRIMARY KEY (id);

--
-- Name: codex_archetype_levels codex_archetype_levels_archetype_id_level_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_archetype_levels
    ADD CONSTRAINT codex_archetype_levels_archetype_id_level_key UNIQUE (archetype_id, level);

--
-- Name: codex_archetype_levels codex_archetype_levels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_archetype_levels
    ADD CONSTRAINT codex_archetype_levels_pkey PRIMARY KEY (id);

--
-- Name: codex_archetypes codex_archetypes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_archetypes
    ADD CONSTRAINT codex_archetypes_pkey PRIMARY KEY (id);

--
-- Name: codex_change_logs codex_change_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_change_logs
    ADD CONSTRAINT codex_change_logs_pkey PRIMARY KEY (id);

--
-- Name: codex_creature_feats codex_creature_feats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_creature_feats
    ADD CONSTRAINT codex_creature_feats_pkey PRIMARY KEY (id);

--
-- Name: codex_equipment codex_equipment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_equipment
    ADD CONSTRAINT codex_equipment_pkey PRIMARY KEY (id);

--
-- Name: codex_feats codex_feats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_feats
    ADD CONSTRAINT codex_feats_pkey PRIMARY KEY (id);

--
-- Name: codex_parts codex_parts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_parts
    ADD CONSTRAINT codex_parts_pkey PRIMARY KEY (id);

--
-- Name: codex_properties codex_properties_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_properties
    ADD CONSTRAINT codex_properties_pkey PRIMARY KEY (id);

--
-- Name: codex_retired_ids codex_retired_ids_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_retired_ids
    ADD CONSTRAINT codex_retired_ids_pkey PRIMARY KEY (entity_type, id);

--
-- Name: codex_skills codex_skills_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_skills
    ADD CONSTRAINT codex_skills_pkey PRIMARY KEY (id);

--
-- Name: codex_species codex_species_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_species
    ADD CONSTRAINT codex_species_pkey PRIMARY KEY (id);

--
-- Name: codex_traits codex_traits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_traits
    ADD CONSTRAINT codex_traits_pkey PRIMARY KEY (id);

--
-- Name: core_rules core_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.core_rules
    ADD CONSTRAINT core_rules_pkey PRIMARY KEY (id);

--
-- Name: crafting_sessions crafting_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crafting_sessions
    ADD CONSTRAINT crafting_sessions_pkey PRIMARY KEY (id);

--
-- Name: encounters encounters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.encounters
    ADD CONSTRAINT encounters_pkey PRIMARY KEY (id);

--
-- Name: official_creatures official_creatures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_creatures
    ADD CONSTRAINT official_creatures_pkey PRIMARY KEY (id);

--
-- Name: official_empowered_techniques official_empowered_techniques_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_empowered_techniques
    ADD CONSTRAINT official_empowered_techniques_pkey PRIMARY KEY (id);

--
-- Name: official_enhanced_items official_enhanced_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_enhanced_items
    ADD CONSTRAINT official_enhanced_items_pkey PRIMARY KEY (id);

--
-- Name: official_items official_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_items
    ADD CONSTRAINT official_items_pkey PRIMARY KEY (id);

--
-- Name: official_powers official_powers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_powers
    ADD CONSTRAINT official_powers_pkey PRIMARY KEY (id);

--
-- Name: official_techniques official_techniques_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_techniques
    ADD CONSTRAINT official_techniques_pkey PRIMARY KEY (id);

--
-- Name: realms_image_categories realms_image_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.realms_image_categories
    ADD CONSTRAINT realms_image_categories_pkey PRIMARY KEY (image_id, category);

--
-- Name: realms_images realms_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.realms_images
    ADD CONSTRAINT realms_images_pkey PRIMARY KEY (id);

--
-- Name: realms_images realms_images_storage_path_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.realms_images
    ADD CONSTRAINT realms_images_storage_path_key UNIQUE (storage_path);

--
-- Name: role_policies role_policies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_policies
    ADD CONSTRAINT role_policies_pkey PRIMARY KEY (role);

--
-- Name: user_creatures user_creatures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_creatures
    ADD CONSTRAINT user_creatures_pkey PRIMARY KEY (id);

--
-- Name: user_empowered_techniques user_empowered_techniques_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_empowered_techniques
    ADD CONSTRAINT user_empowered_techniques_pkey PRIMARY KEY (id);

--
-- Name: user_enhanced_items user_enhanced_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_enhanced_items
    ADD CONSTRAINT user_enhanced_items_pkey PRIMARY KEY (id);

--
-- Name: user_items user_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_items
    ADD CONSTRAINT user_items_pkey PRIMARY KEY (id);

--
-- Name: user_powers user_powers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_powers
    ADD CONSTRAINT user_powers_pkey PRIMARY KEY (id);

--
-- Name: user_profiles user_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_profiles
    ADD CONSTRAINT user_profiles_pkey PRIMARY KEY (id);

--
-- Name: user_species user_species_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_species
    ADD CONSTRAINT user_species_pkey PRIMARY KEY (id);

--
-- Name: user_techniques user_techniques_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_techniques
    ADD CONSTRAINT user_techniques_pkey PRIMARY KEY (id);

--
-- Name: usernames usernames_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usernames
    ADD CONSTRAINT usernames_pkey PRIMARY KEY (username);

--
-- Name: vtt_actions vtt_actions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vtt_actions
    ADD CONSTRAINT vtt_actions_pkey PRIMARY KEY (id);

--
-- Name: vtt_scenes vtt_scenes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vtt_scenes
    ADD CONSTRAINT vtt_scenes_pkey PRIMARY KEY (id);

--
-- Name: vtt_tokens vtt_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vtt_tokens
    ADD CONSTRAINT vtt_tokens_pkey PRIMARY KEY (id);

--
-- Name: campaign_members_campaign_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX campaign_members_campaign_id_idx ON public.campaign_members USING btree (campaign_id);

--
-- Name: campaign_members_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX campaign_members_user_id_idx ON public.campaign_members USING btree (user_id);

--
-- Name: campaign_rolls_campaign_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX campaign_rolls_campaign_id_created_at_idx ON public.campaign_rolls USING btree (campaign_id, created_at);

--
-- Name: campaign_rolls_campaign_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX campaign_rolls_campaign_id_idx ON public.campaign_rolls USING btree (campaign_id);

--
-- Name: campaigns_invite_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX campaigns_invite_code_idx ON public.campaigns USING btree (invite_code);

--
-- Name: campaigns_owner_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX campaigns_owner_id_idx ON public.campaigns USING btree (owner_id);

--
-- Name: character_feats_feat_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_feats_feat_id_idx ON public.character_feats USING btree (feat_id);

--
-- Name: character_feats_source_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX character_feats_source_unique_idx ON public.character_feats USING btree (character_id, feat_kind, source_id) WHERE (source_id IS NOT NULL);

--
-- Name: character_inventory_codex_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_inventory_codex_idx ON public.character_inventory USING btree (codex_equipment_id);

--
-- Name: character_inventory_inventory_row_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX character_inventory_inventory_row_id_key ON public.character_inventory USING btree (inventory_row_id);

--
-- Name: character_inventory_official_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_inventory_official_idx ON public.character_inventory USING btree (official_item_id);

--
-- Name: character_inventory_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_inventory_user_idx ON public.character_inventory USING btree (user_item_id);

--
-- Name: character_note_section_position_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX character_note_section_position_unique_idx ON public.character_note_section_preferences USING btree (character_id, "position") WHERE ("position" IS NOT NULL);

--
-- Name: character_powers_official_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_powers_official_idx ON public.character_powers USING btree (official_power_id);

--
-- Name: character_powers_source_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX character_powers_source_unique_idx ON public.character_powers USING btree (character_id, source_id) WHERE (source_id IS NOT NULL);

--
-- Name: character_powers_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_powers_user_idx ON public.character_powers USING btree (user_power_id);

--
-- Name: character_proficiencies_part_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_proficiencies_part_idx ON public.character_proficiencies USING btree (part_id);

--
-- Name: character_proficiencies_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_proficiencies_property_idx ON public.character_proficiencies USING btree (property_id);

--
-- Name: character_proficiencies_source_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX character_proficiencies_source_unique_idx ON public.character_proficiencies USING btree (character_id, source_id) WHERE (source_id IS NOT NULL);

--
-- Name: character_skills_base_skill_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_skills_base_skill_idx ON public.character_skills USING btree (selected_base_skill_id);

--
-- Name: character_skills_skill_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_skills_skill_id_idx ON public.character_skills USING btree (skill_id);

--
-- Name: character_skills_source_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX character_skills_source_unique_idx ON public.character_skills USING btree (character_id, source_id) WHERE (source_id IS NOT NULL);

--
-- Name: character_species_codex_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_species_codex_idx ON public.character_species USING btree (codex_species_id);

--
-- Name: character_species_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_species_user_idx ON public.character_species USING btree (user_species_id);

--
-- Name: character_techniques_official_empowered_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_techniques_official_empowered_idx ON public.character_techniques USING btree (official_empowered_id);

--
-- Name: character_techniques_official_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_techniques_official_idx ON public.character_techniques USING btree (official_technique_id);

--
-- Name: character_techniques_source_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX character_techniques_source_unique_idx ON public.character_techniques USING btree (character_id, source_id) WHERE (source_id IS NOT NULL);

--
-- Name: character_techniques_user_empowered_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_techniques_user_empowered_idx ON public.character_techniques USING btree (user_empowered_id);

--
-- Name: character_techniques_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_techniques_user_idx ON public.character_techniques USING btree (user_technique_id);

--
-- Name: character_traits_option_parent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_traits_option_parent_idx ON public.character_traits USING btree (option_parent_trait_id);

--
-- Name: character_traits_trait_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX character_traits_trait_id_idx ON public.character_traits USING btree (trait_id);

--
-- Name: characters_archetype_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX characters_archetype_id_idx ON public.characters USING btree (archetype_id);

--
-- Name: characters_archetype_path_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX characters_archetype_path_id_idx ON public.characters USING btree (archetype_path_id);

--
-- Name: characters_user_client_request_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX characters_user_client_request_id_key ON public.characters USING btree (user_id, client_request_id) WHERE (client_request_id IS NOT NULL);

--
-- Name: characters_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX characters_user_id_idx ON public.characters USING btree (user_id);

--
-- Name: characters_user_id_updated_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX characters_user_id_updated_at_idx ON public.characters USING btree (user_id, updated_at);

--
-- Name: codex_archetypes_sources_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX codex_archetypes_sources_gin ON public.codex_archetypes USING gin (sources);

--
-- Name: codex_creature_feats_sources_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX codex_creature_feats_sources_gin ON public.codex_creature_feats USING gin (sources);

--
-- Name: codex_equipment_sources_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX codex_equipment_sources_gin ON public.codex_equipment USING gin (sources);

--
-- Name: codex_feats_sources_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX codex_feats_sources_gin ON public.codex_feats USING gin (sources);

--
-- Name: codex_parts_sources_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX codex_parts_sources_gin ON public.codex_parts USING gin (sources);

--
-- Name: codex_properties_sources_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX codex_properties_sources_gin ON public.codex_properties USING gin (sources);

--
-- Name: codex_skills_sources_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX codex_skills_sources_gin ON public.codex_skills USING gin (sources);

--
-- Name: codex_species_sources_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX codex_species_sources_gin ON public.codex_species USING gin (sources);

--
-- Name: codex_traits_sources_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX codex_traits_sources_gin ON public.codex_traits USING gin (sources);

--
-- Name: encounters_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX encounters_user_id_idx ON public.encounters USING btree (user_id);

--
-- Name: encounters_user_id_updated_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX encounters_user_id_updated_at_idx ON public.encounters USING btree (user_id, updated_at);

--
-- Name: idx_admin_role_audit_target; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_role_audit_target ON public.admin_role_audit USING btree (target_id, created_at DESC);

--
-- Name: idx_characters_visibility; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_characters_visibility ON public.characters USING btree (visibility);

--
-- Name: idx_codex_change_logs_changed_by_changed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_codex_change_logs_changed_by_changed_at ON public.codex_change_logs USING btree (changed_by_user_id, changed_at DESC);

--
-- Name: idx_codex_change_logs_entity_changed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_codex_change_logs_entity_changed_at ON public.codex_change_logs USING btree (entity_type, entity_id, changed_at DESC);

--
-- Name: idx_codex_change_logs_entity_type_changed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_codex_change_logs_entity_type_changed_at ON public.codex_change_logs USING btree (entity_type, changed_at DESC);

--
-- Name: idx_codex_equipment_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_codex_equipment_image_id ON public.codex_equipment USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_codex_species_catalog_listing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_codex_species_catalog_listing ON public.codex_species USING btree (catalog_listing);

--
-- Name: idx_codex_species_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_codex_species_image_id ON public.codex_species USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_crafting_sessions_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_crafting_sessions_updated_at ON public.crafting_sessions USING btree (updated_at DESC);

--
-- Name: idx_crafting_sessions_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_crafting_sessions_user_id ON public.crafting_sessions USING btree (user_id);

--
-- Name: idx_official_creatures_catalog_listing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_creatures_catalog_listing ON public.official_creatures USING btree (catalog_listing);

--
-- Name: idx_official_creatures_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_creatures_image_id ON public.official_creatures USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_official_empowered_techniques_catalog_listing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_empowered_techniques_catalog_listing ON public.official_empowered_techniques USING btree (catalog_listing);

--
-- Name: idx_official_empowered_techniques_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_empowered_techniques_image_id ON public.official_empowered_techniques USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_official_enhanced_items_base_item_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_enhanced_items_base_item_name ON public.official_enhanced_items USING btree (lower(base_item_name));

--
-- Name: idx_official_enhanced_items_catalog_listing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_enhanced_items_catalog_listing ON public.official_enhanced_items USING btree (catalog_listing);

--
-- Name: idx_official_enhanced_items_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_enhanced_items_name ON public.official_enhanced_items USING btree (lower(name));

--
-- Name: idx_official_enhanced_items_power_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_enhanced_items_power_name ON public.official_enhanced_items USING btree (lower(power_name));

--
-- Name: idx_official_enhanced_items_rarity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_enhanced_items_rarity ON public.official_enhanced_items USING btree (rarity);

--
-- Name: idx_official_enhanced_items_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_enhanced_items_updated_at ON public.official_enhanced_items USING btree (updated_at DESC);

--
-- Name: idx_official_items_catalog_listing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_items_catalog_listing ON public.official_items USING btree (catalog_listing);

--
-- Name: idx_official_items_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_items_image_id ON public.official_items USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_official_powers_catalog_listing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_powers_catalog_listing ON public.official_powers USING btree (catalog_listing);

--
-- Name: idx_official_powers_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_powers_image_id ON public.official_powers USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_official_techniques_catalog_listing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_techniques_catalog_listing ON public.official_techniques USING btree (catalog_listing);

--
-- Name: idx_official_techniques_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_official_techniques_image_id ON public.official_techniques USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_realms_image_categories_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_realms_image_categories_category ON public.realms_image_categories USING btree (category);

--
-- Name: idx_realms_images_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_realms_images_created_at ON public.realms_images USING btree (created_at DESC);

--
-- Name: idx_realms_images_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_realms_images_created_by ON public.realms_images USING btree (created_by);

--
-- Name: idx_realms_images_name_ilike; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_realms_images_name_ilike ON public.realms_images USING btree (lower(name));

--
-- Name: idx_role_policies_updated_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_role_policies_updated_by ON public.role_policies USING btree (updated_by);

--
-- Name: idx_user_creatures_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_creatures_image_id ON public.user_creatures USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_user_empowered_techniques_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_empowered_techniques_image_id ON public.user_empowered_techniques USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_user_enhanced_items_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_enhanced_items_updated_at ON public.user_enhanced_items USING btree (updated_at DESC);

--
-- Name: idx_user_enhanced_items_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_enhanced_items_user_id ON public.user_enhanced_items USING btree (user_id);

--
-- Name: idx_user_items_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_items_image_id ON public.user_items USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_user_powers_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_powers_image_id ON public.user_powers USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_user_species_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_species_image_id ON public.user_species USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_user_techniques_image_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_techniques_image_id ON public.user_techniques USING btree (image_id) WHERE (image_id IS NOT NULL);

--
-- Name: idx_usernames_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usernames_user_id ON public.usernames USING btree (user_id);

--
-- Name: idx_vtt_actions_token_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vtt_actions_token_id ON public.vtt_actions USING btree (token_id);

--
-- Name: official_items_type_rarity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX official_items_type_rarity_idx ON public.official_items USING btree (type, rarity);

--
-- Name: official_powers_action_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX official_powers_action_type_idx ON public.official_powers USING btree (action_type);

--
-- Name: official_techniques_action_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX official_techniques_action_type_idx ON public.official_techniques USING btree (action_type);

--
-- Name: user_creatures_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_creatures_user_id_idx ON public.user_creatures USING btree (user_id);

--
-- Name: user_empowered_techniques_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_empowered_techniques_user_id_idx ON public.user_empowered_techniques USING btree (user_id);

--
-- Name: user_items_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_items_user_id_idx ON public.user_items USING btree (user_id);

--
-- Name: user_items_user_id_type_rarity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_items_user_id_type_rarity_idx ON public.user_items USING btree (user_id, type, rarity);

--
-- Name: user_powers_user_id_action_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_powers_user_id_action_type_idx ON public.user_powers USING btree (user_id, action_type);

--
-- Name: user_powers_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_powers_user_id_idx ON public.user_powers USING btree (user_id);

--
-- Name: user_profiles_username_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_profiles_username_key ON public.user_profiles USING btree (username);

--
-- Name: user_species_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_species_user_id_idx ON public.user_species USING btree (user_id);

--
-- Name: user_techniques_user_id_action_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_techniques_user_id_action_type_idx ON public.user_techniques USING btree (user_id, action_type);

--
-- Name: user_techniques_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_techniques_user_id_idx ON public.user_techniques USING btree (user_id);

--
-- Name: vtt_actions_scene_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vtt_actions_scene_created_idx ON public.vtt_actions USING btree (scene_id, created_at DESC);

--
-- Name: vtt_actions_scene_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vtt_actions_scene_status_idx ON public.vtt_actions USING btree (scene_id, status);

--
-- Name: vtt_scenes_campaign_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vtt_scenes_campaign_active_idx ON public.vtt_scenes USING btree (campaign_id, is_active, updated_at DESC);

--
-- Name: vtt_scenes_encounter_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vtt_scenes_encounter_idx ON public.vtt_scenes USING btree (encounter_id);

--
-- Name: vtt_tokens_scene_combatant_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX vtt_tokens_scene_combatant_unique ON public.vtt_tokens USING btree (scene_id, combatant_id) WHERE (combatant_id IS NOT NULL);

--
-- Name: vtt_tokens_scene_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vtt_tokens_scene_idx ON public.vtt_tokens USING btree (scene_id, created_at);

--
-- Name: character_inventory assert_character_library_owner; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER assert_character_library_owner BEFORE INSERT OR UPDATE ON public.character_inventory FOR EACH ROW EXECUTE FUNCTION public.assert_character_library_owner();

--
-- Name: character_powers assert_character_library_owner; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER assert_character_library_owner BEFORE INSERT OR UPDATE ON public.character_powers FOR EACH ROW EXECUTE FUNCTION public.assert_character_library_owner();

--
-- Name: character_species assert_character_library_owner; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER assert_character_library_owner BEFORE INSERT OR UPDATE ON public.character_species FOR EACH ROW EXECUTE FUNCTION public.assert_character_library_owner();

--
-- Name: character_techniques assert_character_library_owner; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER assert_character_library_owner BEFORE INSERT OR UPDATE ON public.character_techniques FOR EACH ROW EXECUTE FUNCTION public.assert_character_library_owner();

--
-- Name: campaigns campaigns_roster_members_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER campaigns_roster_members_only BEFORE INSERT OR UPDATE OF characters ON public.campaigns FOR EACH ROW EXECUTE FUNCTION private.enforce_campaign_roster_members();

--
-- Name: codex_archetypes codex_archetypes_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER codex_archetypes_touch_updated_at BEFORE UPDATE ON public.codex_archetypes FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

--
-- Name: codex_creature_feats codex_creature_feats_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER codex_creature_feats_touch_updated_at BEFORE UPDATE ON public.codex_creature_feats FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

--
-- Name: codex_equipment codex_equipment_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER codex_equipment_touch_updated_at BEFORE UPDATE ON public.codex_equipment FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

--
-- Name: codex_feats codex_feats_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER codex_feats_touch_updated_at BEFORE UPDATE ON public.codex_feats FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

--
-- Name: codex_parts codex_parts_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER codex_parts_touch_updated_at BEFORE UPDATE ON public.codex_parts FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

--
-- Name: codex_properties codex_properties_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER codex_properties_touch_updated_at BEFORE UPDATE ON public.codex_properties FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

--
-- Name: codex_skills codex_skills_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER codex_skills_touch_updated_at BEFORE UPDATE ON public.codex_skills FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

--
-- Name: codex_species codex_species_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER codex_species_touch_updated_at BEFORE UPDATE ON public.codex_species FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

--
-- Name: codex_traits codex_traits_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER codex_traits_touch_updated_at BEFORE UPDATE ON public.codex_traits FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

--
-- Name: official_enhanced_items set_official_enhanced_items_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_official_enhanced_items_updated_at BEFORE UPDATE ON public.official_enhanced_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();

--
-- Name: character_ability_components touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_ability_components FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_affiliations touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_affiliations FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_archetype_choices touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_archetype_choices FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_conditions touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_conditions FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_feats touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_feats FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_inventory touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_inventory FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_library_section_preferences touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_library_section_preferences FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_named_notes touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_named_notes FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_note_section_preferences touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_note_section_preferences FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_powers touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_powers FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_proficiencies touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_proficiencies FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_skills touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_skills FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_species touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_species FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_techniques touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_techniques FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_temp_modifiers touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_temp_modifiers FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: character_traits touch_character_parent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_character_parent AFTER INSERT OR DELETE OR UPDATE ON public.character_traits FOR EACH ROW EXECUTE FUNCTION public.touch_character_from_child();

--
-- Name: user_profiles trg_prevent_client_profile_field_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_prevent_client_profile_field_change BEFORE INSERT OR UPDATE ON public.user_profiles FOR EACH ROW EXECUTE FUNCTION public.prevent_client_profile_field_change();

--
-- Name: user_profiles trg_prevent_unauthorized_role_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_prevent_unauthorized_role_change BEFORE INSERT OR UPDATE ON public.user_profiles FOR EACH ROW EXECUTE FUNCTION public.prevent_unauthorized_role_change();

--
-- Name: official_empowered_techniques trg_sync_library_promoted_columns_official_empowered_techniques; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_library_promoted_columns_official_empowered_techniques BEFORE INSERT OR UPDATE ON public.official_empowered_techniques FOR EACH ROW EXECUTE FUNCTION public.sync_library_promoted_columns();

--
-- Name: official_items trg_sync_library_promoted_columns_official_items; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_library_promoted_columns_official_items BEFORE INSERT OR UPDATE ON public.official_items FOR EACH ROW EXECUTE FUNCTION public.sync_library_promoted_columns();

--
-- Name: official_powers trg_sync_library_promoted_columns_official_powers; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_library_promoted_columns_official_powers BEFORE INSERT OR UPDATE ON public.official_powers FOR EACH ROW EXECUTE FUNCTION public.sync_library_promoted_columns();

--
-- Name: official_techniques trg_sync_library_promoted_columns_official_techniques; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_library_promoted_columns_official_techniques BEFORE INSERT OR UPDATE ON public.official_techniques FOR EACH ROW EXECUTE FUNCTION public.sync_library_promoted_columns();

--
-- Name: user_empowered_techniques trg_sync_library_promoted_columns_user_empowered_techniques; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_library_promoted_columns_user_empowered_techniques BEFORE INSERT OR UPDATE ON public.user_empowered_techniques FOR EACH ROW EXECUTE FUNCTION public.sync_library_promoted_columns();

--
-- Name: user_items trg_sync_library_promoted_columns_user_items; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_library_promoted_columns_user_items BEFORE INSERT OR UPDATE ON public.user_items FOR EACH ROW EXECUTE FUNCTION public.sync_library_promoted_columns();

--
-- Name: user_powers trg_sync_library_promoted_columns_user_powers; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_library_promoted_columns_user_powers BEFORE INSERT OR UPDATE ON public.user_powers FOR EACH ROW EXECUTE FUNCTION public.sync_library_promoted_columns();

--
-- Name: user_techniques trg_sync_library_promoted_columns_user_techniques; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_library_promoted_columns_user_techniques BEFORE INSERT OR UPDATE ON public.user_techniques FOR EACH ROW EXECUTE FUNCTION public.sync_library_promoted_columns();

--
-- Name: codex_change_logs trigger_codex_change_logs_keep_latest_ten; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trigger_codex_change_logs_keep_latest_ten AFTER INSERT ON public.codex_change_logs FOR EACH ROW EXECUTE FUNCTION public.prune_codex_change_logs_to_latest_ten();

--
-- Name: campaign_members campaign_members_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.campaign_members
    ADD CONSTRAINT campaign_members_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;

--
-- Name: campaign_rolls campaign_rolls_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.campaign_rolls
    ADD CONSTRAINT campaign_rolls_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: character_ability_components character_ability_components_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_ability_components
    ADD CONSTRAINT character_ability_components_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_affiliations character_affiliations_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_affiliations
    ADD CONSTRAINT character_affiliations_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_archetype_choices character_archetype_choices_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_archetype_choices
    ADD CONSTRAINT character_archetype_choices_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_conditions character_conditions_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_conditions
    ADD CONSTRAINT character_conditions_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_feats character_feats_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_feats
    ADD CONSTRAINT character_feats_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_feats character_feats_feat_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_feats
    ADD CONSTRAINT character_feats_feat_id_fkey FOREIGN KEY (feat_id) REFERENCES public.codex_feats(id) ON DELETE RESTRICT;

--
-- Name: character_inventory character_inventory_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_inventory
    ADD CONSTRAINT character_inventory_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_inventory character_inventory_codex_equipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_inventory
    ADD CONSTRAINT character_inventory_codex_equipment_id_fkey FOREIGN KEY (codex_equipment_id) REFERENCES public.codex_equipment(id) ON DELETE RESTRICT;

--
-- Name: character_inventory character_inventory_official_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_inventory
    ADD CONSTRAINT character_inventory_official_item_id_fkey FOREIGN KEY (official_item_id) REFERENCES public.official_items(id) ON DELETE RESTRICT;

--
-- Name: character_inventory character_inventory_user_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_inventory
    ADD CONSTRAINT character_inventory_user_item_id_fkey FOREIGN KEY (user_item_id) REFERENCES public.user_items(id) ON DELETE SET NULL;

--
-- Name: character_library_section_preferences character_library_section_preferences_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_library_section_preferences
    ADD CONSTRAINT character_library_section_preferences_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_named_notes character_named_notes_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_named_notes
    ADD CONSTRAINT character_named_notes_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_note_section_preferences character_note_section_preferences_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_note_section_preferences
    ADD CONSTRAINT character_note_section_preferences_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_powers character_powers_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_powers
    ADD CONSTRAINT character_powers_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_powers character_powers_official_power_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_powers
    ADD CONSTRAINT character_powers_official_power_id_fkey FOREIGN KEY (official_power_id) REFERENCES public.official_powers(id) ON DELETE RESTRICT;

--
-- Name: character_powers character_powers_user_power_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_powers
    ADD CONSTRAINT character_powers_user_power_id_fkey FOREIGN KEY (user_power_id) REFERENCES public.user_powers(id) ON DELETE SET NULL;

--
-- Name: character_proficiencies character_proficiencies_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_proficiencies
    ADD CONSTRAINT character_proficiencies_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_proficiencies character_proficiencies_part_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_proficiencies
    ADD CONSTRAINT character_proficiencies_part_id_fkey FOREIGN KEY (part_id) REFERENCES public.codex_parts(id) ON DELETE RESTRICT;

--
-- Name: character_proficiencies character_proficiencies_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_proficiencies
    ADD CONSTRAINT character_proficiencies_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.codex_properties(id) ON DELETE RESTRICT;

--
-- Name: character_skills character_skills_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_skills
    ADD CONSTRAINT character_skills_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_skills character_skills_selected_base_skill_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_skills
    ADD CONSTRAINT character_skills_selected_base_skill_id_fkey FOREIGN KEY (selected_base_skill_id) REFERENCES public.codex_skills(id) ON DELETE RESTRICT;

--
-- Name: character_skills character_skills_skill_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_skills
    ADD CONSTRAINT character_skills_skill_id_fkey FOREIGN KEY (skill_id) REFERENCES public.codex_skills(id) ON DELETE RESTRICT;

--
-- Name: character_species character_species_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_species
    ADD CONSTRAINT character_species_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_species character_species_codex_species_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_species
    ADD CONSTRAINT character_species_codex_species_id_fkey FOREIGN KEY (codex_species_id) REFERENCES public.codex_species(id) ON DELETE RESTRICT;

--
-- Name: character_species character_species_user_species_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_species
    ADD CONSTRAINT character_species_user_species_id_fkey FOREIGN KEY (user_species_id) REFERENCES public.user_species(id) ON DELETE SET NULL;

--
-- Name: character_techniques character_techniques_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_techniques
    ADD CONSTRAINT character_techniques_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_techniques character_techniques_official_empowered_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_techniques
    ADD CONSTRAINT character_techniques_official_empowered_id_fkey FOREIGN KEY (official_empowered_id) REFERENCES public.official_empowered_techniques(id) ON DELETE RESTRICT;

--
-- Name: character_techniques character_techniques_official_technique_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_techniques
    ADD CONSTRAINT character_techniques_official_technique_id_fkey FOREIGN KEY (official_technique_id) REFERENCES public.official_techniques(id) ON DELETE RESTRICT;

--
-- Name: character_techniques character_techniques_user_empowered_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_techniques
    ADD CONSTRAINT character_techniques_user_empowered_id_fkey FOREIGN KEY (user_empowered_id) REFERENCES public.user_empowered_techniques(id) ON DELETE SET NULL;

--
-- Name: character_techniques character_techniques_user_technique_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_techniques
    ADD CONSTRAINT character_techniques_user_technique_id_fkey FOREIGN KEY (user_technique_id) REFERENCES public.user_techniques(id) ON DELETE SET NULL;

--
-- Name: character_temp_modifiers character_temp_modifiers_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_temp_modifiers
    ADD CONSTRAINT character_temp_modifiers_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_traits character_traits_character_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_traits
    ADD CONSTRAINT character_traits_character_id_fkey FOREIGN KEY (character_id) REFERENCES public.characters(id) ON DELETE CASCADE;

--
-- Name: character_traits character_traits_option_parent_trait_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_traits
    ADD CONSTRAINT character_traits_option_parent_trait_id_fkey FOREIGN KEY (option_parent_trait_id) REFERENCES public.codex_traits(id) ON DELETE RESTRICT;

--
-- Name: character_traits character_traits_trait_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_traits
    ADD CONSTRAINT character_traits_trait_id_fkey FOREIGN KEY (trait_id) REFERENCES public.codex_traits(id) ON DELETE RESTRICT;

--
-- Name: characters characters_archetype_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.characters
    ADD CONSTRAINT characters_archetype_id_fkey FOREIGN KEY (archetype_id) REFERENCES public.codex_archetypes(id) ON DELETE RESTRICT;

--
-- Name: characters characters_archetype_path_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.characters
    ADD CONSTRAINT characters_archetype_path_id_fkey FOREIGN KEY (archetype_path_id) REFERENCES public.codex_archetypes(id) ON DELETE RESTRICT;

--
-- Name: characters characters_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.characters
    ADD CONSTRAINT characters_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: codex_archetype_levels codex_archetype_levels_archetype_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_archetype_levels
    ADD CONSTRAINT codex_archetype_levels_archetype_id_fkey FOREIGN KEY (archetype_id) REFERENCES public.codex_archetypes(id) ON DELETE CASCADE;

--
-- Name: codex_change_logs codex_change_logs_changed_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_change_logs
    ADD CONSTRAINT codex_change_logs_changed_by_user_id_fkey FOREIGN KEY (changed_by_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

--
-- Name: codex_equipment codex_equipment_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_equipment
    ADD CONSTRAINT codex_equipment_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: codex_species codex_species_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codex_species
    ADD CONSTRAINT codex_species_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: crafting_sessions crafting_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crafting_sessions
    ADD CONSTRAINT crafting_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: official_creatures official_creatures_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_creatures
    ADD CONSTRAINT official_creatures_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: official_empowered_techniques official_empowered_techniques_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_empowered_techniques
    ADD CONSTRAINT official_empowered_techniques_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: official_items official_items_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_items
    ADD CONSTRAINT official_items_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: official_powers official_powers_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_powers
    ADD CONSTRAINT official_powers_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: official_techniques official_techniques_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.official_techniques
    ADD CONSTRAINT official_techniques_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: realms_image_categories realms_image_categories_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.realms_image_categories
    ADD CONSTRAINT realms_image_categories_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE CASCADE;

--
-- Name: realms_images realms_images_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.realms_images
    ADD CONSTRAINT realms_images_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

--
-- Name: role_policies role_policies_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_policies
    ADD CONSTRAINT role_policies_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;

--
-- Name: user_creatures user_creatures_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_creatures
    ADD CONSTRAINT user_creatures_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: user_creatures user_creatures_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_creatures
    ADD CONSTRAINT user_creatures_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: user_empowered_techniques user_empowered_techniques_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_empowered_techniques
    ADD CONSTRAINT user_empowered_techniques_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: user_empowered_techniques user_empowered_techniques_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_empowered_techniques
    ADD CONSTRAINT user_empowered_techniques_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON DELETE CASCADE;

--
-- Name: user_enhanced_items user_enhanced_items_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_enhanced_items
    ADD CONSTRAINT user_enhanced_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: user_items user_items_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_items
    ADD CONSTRAINT user_items_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: user_items user_items_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_items
    ADD CONSTRAINT user_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: user_powers user_powers_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_powers
    ADD CONSTRAINT user_powers_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: user_powers user_powers_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_powers
    ADD CONSTRAINT user_powers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: user_species user_species_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_species
    ADD CONSTRAINT user_species_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: user_species user_species_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_species
    ADD CONSTRAINT user_species_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON DELETE CASCADE;

--
-- Name: user_techniques user_techniques_image_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_techniques
    ADD CONSTRAINT user_techniques_image_id_fkey FOREIGN KEY (image_id) REFERENCES public.realms_images(id) ON DELETE SET NULL;

--
-- Name: user_techniques user_techniques_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_techniques
    ADD CONSTRAINT user_techniques_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: usernames usernames_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usernames
    ADD CONSTRAINT usernames_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: vtt_actions vtt_actions_scene_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vtt_actions
    ADD CONSTRAINT vtt_actions_scene_id_fkey FOREIGN KEY (scene_id) REFERENCES public.vtt_scenes(id) ON DELETE CASCADE;

--
-- Name: vtt_actions vtt_actions_token_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vtt_actions
    ADD CONSTRAINT vtt_actions_token_id_fkey FOREIGN KEY (token_id) REFERENCES public.vtt_tokens(id) ON DELETE SET NULL;

--
-- Name: vtt_scenes vtt_scenes_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vtt_scenes
    ADD CONSTRAINT vtt_scenes_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;

--
-- Name: vtt_scenes vtt_scenes_encounter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vtt_scenes
    ADD CONSTRAINT vtt_scenes_encounter_id_fkey FOREIGN KEY (encounter_id) REFERENCES public.encounters(id) ON DELETE SET NULL;

--
-- Name: vtt_tokens vtt_tokens_scene_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vtt_tokens
    ADD CONSTRAINT vtt_tokens_scene_id_fkey FOREIGN KEY (scene_id) REFERENCES public.vtt_scenes(id) ON DELETE CASCADE;

--
-- Name: official_creatures Admin can delete official creatures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete official creatures" ON public.official_creatures FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_empowered_techniques Admin can delete official empowered techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete official empowered techniques" ON public.official_empowered_techniques FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_enhanced_items Admin can delete official enhanced items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete official enhanced items" ON public.official_enhanced_items FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_items Admin can delete official items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete official items" ON public.official_items FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_powers Admin can delete official powers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete official powers" ON public.official_powers FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_techniques Admin can delete official techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete official techniques" ON public.official_techniques FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_creatures Admin can insert official creatures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert official creatures" ON public.official_creatures FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_empowered_techniques Admin can insert official empowered techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert official empowered techniques" ON public.official_empowered_techniques FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_enhanced_items Admin can insert official enhanced items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert official enhanced items" ON public.official_enhanced_items FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_items Admin can insert official items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert official items" ON public.official_items FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_powers Admin can insert official powers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert official powers" ON public.official_powers FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_techniques Admin can insert official techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert official techniques" ON public.official_techniques FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_creatures Admin can update official creatures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update official creatures" ON public.official_creatures FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_empowered_techniques Admin can update official empowered techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update official empowered techniques" ON public.official_empowered_techniques FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_enhanced_items Admin can update official enhanced items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update official enhanced items" ON public.official_enhanced_items FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_items Admin can update official items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update official items" ON public.official_items FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_powers Admin can update official powers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update official powers" ON public.official_powers FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: official_techniques Admin can update official techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update official techniques" ON public.official_techniques FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles
  WHERE ((user_profiles.id = (( SELECT auth.uid() AS uid))::text) AND (user_profiles.role = 'admin'::public."UserRole")))));

--
-- Name: admin_role_audit Admins can read role audit; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can read role audit" ON public.admin_role_audit FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.user_profiles up
  WHERE ((up.id = (( SELECT auth.uid() AS uid))::text) AND (up.role = 'admin'::public."UserRole")))));

--
-- Name: codex_archetype_levels Anyone can read codex archetype levels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex archetype levels" ON public.codex_archetype_levels FOR SELECT USING (true);

--
-- Name: codex_archetypes Anyone can read codex archetypes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex archetypes" ON public.codex_archetypes FOR SELECT USING (true);

--
-- Name: codex_creature_feats Anyone can read codex creature feats; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex creature feats" ON public.codex_creature_feats FOR SELECT USING (true);

--
-- Name: codex_equipment Anyone can read codex equipment; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex equipment" ON public.codex_equipment FOR SELECT USING (true);

--
-- Name: codex_feats Anyone can read codex feats; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex feats" ON public.codex_feats FOR SELECT USING (true);

--
-- Name: codex_parts Anyone can read codex parts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex parts" ON public.codex_parts FOR SELECT USING (true);

--
-- Name: codex_properties Anyone can read codex properties; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex properties" ON public.codex_properties FOR SELECT USING (true);

--
-- Name: codex_skills Anyone can read codex skills; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex skills" ON public.codex_skills FOR SELECT USING (true);

--
-- Name: codex_species Anyone can read codex species; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex species" ON public.codex_species FOR SELECT USING (true);

--
-- Name: codex_traits Anyone can read codex traits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read codex traits" ON public.codex_traits FOR SELECT USING (true);

--
-- Name: core_rules Anyone can read core rules; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read core rules" ON public.core_rules FOR SELECT USING (true);

--
-- Name: official_creatures Anyone can read official creatures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read official creatures" ON public.official_creatures FOR SELECT USING (true);

--
-- Name: official_empowered_techniques Anyone can read official empowered techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read official empowered techniques" ON public.official_empowered_techniques FOR SELECT USING (true);

--
-- Name: official_enhanced_items Anyone can read official enhanced items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read official enhanced items" ON public.official_enhanced_items FOR SELECT USING (true);

--
-- Name: official_items Anyone can read official items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read official items" ON public.official_items FOR SELECT USING (true);

--
-- Name: official_powers Anyone can read official powers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read official powers" ON public.official_powers FOR SELECT USING (true);

--
-- Name: official_techniques Anyone can read official techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read official techniques" ON public.official_techniques FOR SELECT USING (true);

--
-- Name: realms_image_categories Anyone can read realms image categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read realms image categories" ON public.realms_image_categories FOR SELECT USING (true);

--
-- Name: realms_images Anyone can read realms images; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read realms images" ON public.realms_images FOR SELECT USING (true);

--
-- Name: campaign_rolls Campaign participants can read rolls; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Campaign participants can read rolls" ON public.campaign_rolls FOR SELECT USING (private.auth_is_campaign_participant(campaign_id));

--
-- Name: campaign_rolls Owner or author deletes rolls; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner or author deletes rolls" ON public.campaign_rolls FOR DELETE USING ((private.auth_is_campaign_owner(campaign_id) OR ((user_id = (( SELECT auth.uid() AS uid))::text) AND private.auth_is_campaign_participant(campaign_id))));

--
-- Name: campaign_rolls Participants insert own rolls; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Participants insert own rolls" ON public.campaign_rolls FOR INSERT WITH CHECK (((user_id = (( SELECT auth.uid() AS uid))::text) AND private.auth_is_campaign_participant(campaign_id)));

--
-- Name: characters Users can delete own characters; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own characters" ON public.characters FOR DELETE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_creatures Users can delete own creatures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own creatures" ON public.user_creatures FOR DELETE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_empowered_techniques Users can delete own empowered techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own empowered techniques" ON public.user_empowered_techniques FOR DELETE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: encounters Users can delete own encounters; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own encounters" ON public.encounters FOR DELETE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_items Users can delete own items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own items" ON public.user_items FOR DELETE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_powers Users can delete own powers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own powers" ON public.user_powers FOR DELETE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_species Users can delete own species; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own species" ON public.user_species FOR DELETE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_techniques Users can delete own techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own techniques" ON public.user_techniques FOR DELETE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_creatures Users can insert own creatures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own creatures" ON public.user_creatures FOR INSERT TO authenticated WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_empowered_techniques Users can insert own empowered techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own empowered techniques" ON public.user_empowered_techniques FOR INSERT TO authenticated WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: encounters Users can insert own encounters; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own encounters" ON public.encounters FOR INSERT TO authenticated WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_items Users can insert own items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own items" ON public.user_items FOR INSERT TO authenticated WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_powers Users can insert own powers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own powers" ON public.user_powers FOR INSERT TO authenticated WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_profiles Users can insert own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own profile" ON public.user_profiles FOR INSERT TO authenticated WITH CHECK ((id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_species Users can insert own species; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own species" ON public.user_species FOR INSERT TO authenticated WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_techniques Users can insert own techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own techniques" ON public.user_techniques FOR INSERT TO authenticated WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_creatures Users can read own creatures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own creatures" ON public.user_creatures FOR SELECT TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_empowered_techniques Users can read own empowered techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own empowered techniques" ON public.user_empowered_techniques FOR SELECT TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: encounters Users can read own encounters; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own encounters" ON public.encounters FOR SELECT TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_items Users can read own items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own items" ON public.user_items FOR SELECT TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_powers Users can read own powers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own powers" ON public.user_powers FOR SELECT TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_profiles Users can read own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own profile" ON public.user_profiles FOR SELECT TO authenticated USING ((id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_species Users can read own species; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own species" ON public.user_species FOR SELECT TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_techniques Users can read own techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own techniques" ON public.user_techniques FOR SELECT TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: usernames Users can read own username; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own username" ON public.usernames FOR SELECT TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_creatures Users can update own creatures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own creatures" ON public.user_creatures FOR UPDATE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text)) WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_empowered_techniques Users can update own empowered techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own empowered techniques" ON public.user_empowered_techniques FOR UPDATE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text)) WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: encounters Users can update own encounters; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own encounters" ON public.encounters FOR UPDATE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text)) WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_items Users can update own items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own items" ON public.user_items FOR UPDATE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text)) WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_powers Users can update own powers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own powers" ON public.user_powers FOR UPDATE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text)) WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_profiles Users can update own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own profile" ON public.user_profiles FOR UPDATE TO authenticated USING ((id = (( SELECT auth.uid() AS uid))::text)) WITH CHECK ((id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_species Users can update own species; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own species" ON public.user_species FOR UPDATE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text)) WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: user_techniques Users can update own techniques; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own techniques" ON public.user_techniques FOR UPDATE TO authenticated USING ((user_id = (( SELECT auth.uid() AS uid))::text)) WITH CHECK ((user_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: admin_role_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.admin_role_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: campaign_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.campaign_members ENABLE ROW LEVEL SECURITY;

--
-- Name: campaign_members campaign_members_delete_owner_or_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY campaign_members_delete_owner_or_self ON public.campaign_members FOR DELETE TO authenticated USING (((user_id = (( SELECT auth.uid() AS uid))::text) OR private.auth_is_campaign_owner(campaign_id)));

--
-- Name: campaign_members campaign_members_insert_owner_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY campaign_members_insert_owner_self ON public.campaign_members FOR INSERT TO authenticated WITH CHECK ((private.auth_is_campaign_owner(campaign_id) AND (user_id = (( SELECT auth.uid() AS uid))::text)));

--
-- Name: campaign_members campaign_members_select_participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY campaign_members_select_participants ON public.campaign_members FOR SELECT TO authenticated USING (((user_id = (( SELECT auth.uid() AS uid))::text) OR private.auth_is_campaign_owner(campaign_id)));

--
-- Name: campaign_rolls; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.campaign_rolls ENABLE ROW LEVEL SECURITY;

--
-- Name: campaigns; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;

--
-- Name: campaigns campaigns_owner_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY campaigns_owner_delete ON public.campaigns FOR DELETE TO authenticated USING ((owner_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: campaigns campaigns_owner_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY campaigns_owner_insert ON public.campaigns FOR INSERT TO authenticated WITH CHECK ((owner_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: campaigns campaigns_owner_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY campaigns_owner_update ON public.campaigns FOR UPDATE TO authenticated USING ((owner_id = (( SELECT auth.uid() AS uid))::text)) WITH CHECK ((owner_id = (( SELECT auth.uid() AS uid))::text));

--
-- Name: campaigns campaigns_select_participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY campaigns_select_participants ON public.campaigns FOR SELECT TO authenticated USING (((owner_id = (( SELECT auth.uid() AS uid))::text) OR private.auth_is_campaign_participant(id)));

--
-- Name: character_ability_components; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_ability_components ENABLE ROW LEVEL SECURITY;

--
-- Name: character_affiliations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_affiliations ENABLE ROW LEVEL SECURITY;

--
-- Name: character_archetype_choices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_archetype_choices ENABLE ROW LEVEL SECURITY;

--
-- Name: character_ability_components character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_ability_components FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_ability_components.character_id))));

--
-- Name: character_affiliations character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_affiliations FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_affiliations.character_id))));

--
-- Name: character_archetype_choices character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_archetype_choices FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_archetype_choices.character_id))));

--
-- Name: character_conditions character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_conditions FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_conditions.character_id))));

--
-- Name: character_feats character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_feats FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_feats.character_id))));

--
-- Name: character_inventory character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_inventory FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_inventory.character_id))));

--
-- Name: character_library_section_preferences character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_library_section_preferences FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_library_section_preferences.character_id))));

--
-- Name: character_named_notes character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_named_notes FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_named_notes.character_id))));

--
-- Name: character_note_section_preferences character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_note_section_preferences FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_note_section_preferences.character_id))));

--
-- Name: character_powers character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_powers FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_powers.character_id))));

--
-- Name: character_proficiencies character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_proficiencies FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_proficiencies.character_id))));

--
-- Name: character_skills character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_skills FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_skills.character_id))));

--
-- Name: character_species character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_species FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_species.character_id))));

--
-- Name: character_techniques character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_techniques FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_techniques.character_id))));

--
-- Name: character_temp_modifiers character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_temp_modifiers FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_temp_modifiers.character_id))));

--
-- Name: character_traits character_child_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY character_child_select ON public.character_traits FOR SELECT TO authenticated, anon USING ((EXISTS ( SELECT 1
   FROM public.characters c
  WHERE (c.id = character_traits.character_id))));

--
-- Name: character_conditions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_conditions ENABLE ROW LEVEL SECURITY;

--
-- Name: character_feats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_feats ENABLE ROW LEVEL SECURITY;

--
-- Name: character_inventory; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_inventory ENABLE ROW LEVEL SECURITY;

--
-- Name: character_library_section_preferences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_library_section_preferences ENABLE ROW LEVEL SECURITY;

--
-- Name: character_named_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_named_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: character_note_section_preferences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_note_section_preferences ENABLE ROW LEVEL SECURITY;

--
-- Name: character_powers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_powers ENABLE ROW LEVEL SECURITY;

--
-- Name: character_proficiencies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_proficiencies ENABLE ROW LEVEL SECURITY;

--
-- Name: character_skills; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_skills ENABLE ROW LEVEL SECURITY;

--
-- Name: character_species; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_species ENABLE ROW LEVEL SECURITY;

--
-- Name: character_techniques; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_techniques ENABLE ROW LEVEL SECURITY;

--
-- Name: character_temp_modifiers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_temp_modifiers ENABLE ROW LEVEL SECURITY;

--
-- Name: character_traits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.character_traits ENABLE ROW LEVEL SECURITY;

--
-- Name: characters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;

--
-- Name: characters characters_select_authenticated; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY characters_select_authenticated ON public.characters FOR SELECT TO authenticated USING (((user_id = (( SELECT auth.uid() AS uid))::text) OR (visibility = 'public'::text) OR ((visibility = 'campaign'::text) AND (EXISTS ( SELECT 1
   FROM (public.campaigns c
     CROSS JOIN LATERAL jsonb_array_elements(
        CASE
            WHEN (c.characters IS NULL) THEN '[]'::jsonb
            WHEN (jsonb_typeof(c.characters) = 'array'::text) THEN c.characters
            ELSE '[]'::jsonb
        END) elem(value))
  WHERE ((((elem.value ? 'characterId'::text) AND ((elem.value ->> 'characterId'::text) = characters.id) AND ((elem.value ->> 'userId'::text) = characters.user_id)) OR ((elem.value ? 'character_id'::text) AND ((elem.value ->> 'character_id'::text) = characters.id) AND ((elem.value ->> 'user_id'::text) = characters.user_id))) AND private.auth_is_campaign_participant(c.id) AND private.campaign_roster_user_joined(c.id,
        CASE
            WHEN (elem.value ? 'userId'::text) THEN (elem.value ->> 'userId'::text)
            ELSE (elem.value ->> 'user_id'::text)
        END)))))));

--
-- Name: characters characters_select_public_anon; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY characters_select_public_anon ON public.characters FOR SELECT TO anon USING ((visibility = 'public'::text));

--
-- Name: codex_archetype_levels; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_archetype_levels ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_archetypes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_archetypes ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_change_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_change_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_change_logs codex_change_logs_admin_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY codex_change_logs_admin_select ON public.codex_change_logs FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles up
  WHERE ((up.id = (( SELECT auth.uid() AS uid))::text) AND (up.role = 'admin'::public."UserRole")))));

--
-- Name: codex_creature_feats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_creature_feats ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_equipment; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_equipment ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_feats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_feats ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_parts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_parts ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_properties; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_properties ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_retired_ids; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_retired_ids ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_skills; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_skills ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_species; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_species ENABLE ROW LEVEL SECURITY;

--
-- Name: codex_traits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codex_traits ENABLE ROW LEVEL SECURITY;

--
-- Name: core_rules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.core_rules ENABLE ROW LEVEL SECURITY;

--
-- Name: crafting_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.crafting_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: crafting_sessions crafting_sessions_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY crafting_sessions_delete ON public.crafting_sessions FOR DELETE USING (((( SELECT auth.uid() AS uid))::text = user_id));

--
-- Name: crafting_sessions crafting_sessions_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY crafting_sessions_insert ON public.crafting_sessions FOR INSERT WITH CHECK (((( SELECT auth.uid() AS uid))::text = user_id));

--
-- Name: crafting_sessions crafting_sessions_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY crafting_sessions_select ON public.crafting_sessions FOR SELECT USING (((( SELECT auth.uid() AS uid))::text = user_id));

--
-- Name: crafting_sessions crafting_sessions_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY crafting_sessions_update ON public.crafting_sessions FOR UPDATE USING (((( SELECT auth.uid() AS uid))::text = user_id)) WITH CHECK (((( SELECT auth.uid() AS uid))::text = user_id));

--
-- Name: encounters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.encounters ENABLE ROW LEVEL SECURITY;

--
-- Name: official_creatures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.official_creatures ENABLE ROW LEVEL SECURITY;

--
-- Name: official_empowered_techniques; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.official_empowered_techniques ENABLE ROW LEVEL SECURITY;

--
-- Name: official_enhanced_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.official_enhanced_items ENABLE ROW LEVEL SECURITY;

--
-- Name: official_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.official_items ENABLE ROW LEVEL SECURITY;

--
-- Name: official_powers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.official_powers ENABLE ROW LEVEL SECURITY;

--
-- Name: official_techniques; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.official_techniques ENABLE ROW LEVEL SECURITY;

--
-- Name: realms_image_categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.realms_image_categories ENABLE ROW LEVEL SECURITY;

--
-- Name: realms_images; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.realms_images ENABLE ROW LEVEL SECURITY;

--
-- Name: role_policies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.role_policies ENABLE ROW LEVEL SECURITY;

--
-- Name: role_policies role_policies_admin_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY role_policies_admin_delete ON public.role_policies FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles up
  WHERE ((up.id = (( SELECT auth.uid() AS uid))::text) AND (up.role = 'admin'::public."UserRole")))));

--
-- Name: role_policies role_policies_admin_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY role_policies_admin_insert ON public.role_policies FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.user_profiles up
  WHERE ((up.id = (( SELECT auth.uid() AS uid))::text) AND (up.role = 'admin'::public."UserRole")))));

--
-- Name: role_policies role_policies_admin_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY role_policies_admin_update ON public.role_policies FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_profiles up
  WHERE ((up.id = (( SELECT auth.uid() AS uid))::text) AND (up.role = 'admin'::public."UserRole"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.user_profiles up
  WHERE ((up.id = (( SELECT auth.uid() AS uid))::text) AND (up.role = 'admin'::public."UserRole")))));

--
-- Name: role_policies role_policies_select_scoped; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY role_policies_select_scoped ON public.role_policies FOR SELECT TO authenticated USING (((role = ( SELECT up.role
   FROM public.user_profiles up
  WHERE (up.id = (( SELECT auth.uid() AS uid))::text))) OR (EXISTS ( SELECT 1
   FROM public.user_profiles up
  WHERE ((up.id = (( SELECT auth.uid() AS uid))::text) AND (up.role = 'admin'::public."UserRole"))))));

--
-- Name: user_creatures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_creatures ENABLE ROW LEVEL SECURITY;

--
-- Name: user_empowered_techniques; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_empowered_techniques ENABLE ROW LEVEL SECURITY;

--
-- Name: user_enhanced_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_enhanced_items ENABLE ROW LEVEL SECURITY;

--
-- Name: user_enhanced_items user_enhanced_items_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_enhanced_items_delete ON public.user_enhanced_items FOR DELETE USING (((( SELECT auth.uid() AS uid))::text = user_id));

--
-- Name: user_enhanced_items user_enhanced_items_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_enhanced_items_insert ON public.user_enhanced_items FOR INSERT WITH CHECK (((( SELECT auth.uid() AS uid))::text = user_id));

--
-- Name: user_enhanced_items user_enhanced_items_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_enhanced_items_select ON public.user_enhanced_items FOR SELECT USING (((( SELECT auth.uid() AS uid))::text = user_id));

--
-- Name: user_enhanced_items user_enhanced_items_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY user_enhanced_items_update ON public.user_enhanced_items FOR UPDATE USING (((( SELECT auth.uid() AS uid))::text = user_id)) WITH CHECK (((( SELECT auth.uid() AS uid))::text = user_id));

--
-- Name: user_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_items ENABLE ROW LEVEL SECURITY;

--
-- Name: user_powers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_powers ENABLE ROW LEVEL SECURITY;

--
-- Name: user_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: user_species; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_species ENABLE ROW LEVEL SECURITY;

--
-- Name: user_techniques; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_techniques ENABLE ROW LEVEL SECURITY;

--
-- Name: usernames; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.usernames ENABLE ROW LEVEL SECURITY;

--
-- Name: vtt_actions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.vtt_actions ENABLE ROW LEVEL SECURITY;

--
-- Name: vtt_actions vtt_actions_delete_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_actions_delete_owner ON public.vtt_actions FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_actions.scene_id) AND private.auth_is_vtt_campaign_owner(s.campaign_id)))));

--
-- Name: vtt_actions vtt_actions_insert_participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_actions_insert_participants ON public.vtt_actions FOR INSERT TO authenticated WITH CHECK (((user_id = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_actions.scene_id) AND private.auth_is_vtt_campaign_participant(s.campaign_id))))));

--
-- Name: vtt_actions vtt_actions_select_participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_actions_select_participants ON public.vtt_actions FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_actions.scene_id) AND private.auth_is_vtt_campaign_participant(s.campaign_id)))));

--
-- Name: vtt_actions vtt_actions_update_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_actions_update_owner ON public.vtt_actions FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_actions.scene_id) AND private.auth_is_vtt_campaign_owner(s.campaign_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_actions.scene_id) AND private.auth_is_vtt_campaign_owner(s.campaign_id)))));

--
-- Name: vtt_scenes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.vtt_scenes ENABLE ROW LEVEL SECURITY;

--
-- Name: vtt_scenes vtt_scenes_delete_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_scenes_delete_owner ON public.vtt_scenes FOR DELETE TO authenticated USING (private.auth_is_vtt_campaign_owner(campaign_id));

--
-- Name: vtt_scenes vtt_scenes_insert_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_scenes_insert_owner ON public.vtt_scenes FOR INSERT TO authenticated WITH CHECK (private.auth_is_vtt_campaign_owner(campaign_id));

--
-- Name: vtt_scenes vtt_scenes_select_participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_scenes_select_participants ON public.vtt_scenes FOR SELECT TO authenticated USING (private.auth_is_vtt_campaign_participant(campaign_id));

--
-- Name: vtt_scenes vtt_scenes_update_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_scenes_update_owner ON public.vtt_scenes FOR UPDATE TO authenticated USING (private.auth_is_vtt_campaign_owner(campaign_id)) WITH CHECK (private.auth_is_vtt_campaign_owner(campaign_id));

--
-- Name: vtt_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.vtt_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: vtt_tokens vtt_tokens_delete_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_tokens_delete_owner ON public.vtt_tokens FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_tokens.scene_id) AND private.auth_is_vtt_campaign_owner(s.campaign_id)))));

--
-- Name: vtt_tokens vtt_tokens_insert_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_tokens_insert_owner ON public.vtt_tokens FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_tokens.scene_id) AND private.auth_is_vtt_campaign_owner(s.campaign_id)))));

--
-- Name: vtt_tokens vtt_tokens_select_participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_tokens_select_participants ON public.vtt_tokens FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_tokens.scene_id) AND private.auth_is_vtt_campaign_participant(s.campaign_id)))));

--
-- Name: vtt_tokens vtt_tokens_update_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vtt_tokens_update_owner ON public.vtt_tokens FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_tokens.scene_id) AND private.auth_is_vtt_campaign_owner(s.campaign_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.vtt_scenes s
  WHERE ((s.id = vtt_tokens.scene_id) AND private.auth_is_vtt_campaign_owner(s.campaign_id)))));
