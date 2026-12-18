-- M4 RM-09 PR 1: Codex/Library admin release workspace (database layer).
-- ClickUp 1dfe8wf68en. Direct admin editing of live rule tables stays allowed;
-- the single-writer lock ships in PR 2.
--
-- Apply / withdraw also insert private.rules_guard_bypass so live-table
-- DELETE and archetype-level rewrites can land while the M4 numeric guard
-- is closed. Keep both marker rows through COMMIT (deferred level checks).

-- ---------------------------------------------------------------------------
-- A. Additive data model
-- ---------------------------------------------------------------------------
ALTER TABLE public.rules_releases
  ADD COLUMN review_state text NOT NULL DEFAULT 'preparing'
    CHECK (review_state IN ('preparing', 'submitted', 'approved', 'rejected')),
  ADD COLUMN submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN submitted_at timestamptz,
  ADD COLUMN approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN released_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN withdrawn_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN withdrawn_at timestamptz,
  ADD COLUMN discarded_at timestamptz;

CREATE UNIQUE INDEX rules_releases_one_open_draft
  ON public.rules_releases ((status))
  WHERE status = 'draft' AND discarded_at IS NULL;

COMMENT ON INDEX public.rules_releases_one_open_draft IS
  'At most one open draft release (status = draft and discarded_at IS NULL).';

CREATE TABLE private.rules_release_changes (
  release_version text NOT NULL REFERENCES public.rules_releases(version),
  table_name text NOT NULL CHECK (table_name IN (
    'core_rules',
    'codex_archetypes',
    'codex_archetype_levels',
    'codex_creature_feats',
    'codex_equipment',
    'codex_feats',
    'codex_parts',
    'codex_properties',
    'codex_skills',
    'codex_species',
    'codex_traits',
    'official_powers',
    'official_techniques',
    'official_empowered_techniques',
    'official_items',
    'official_enhanced_items',
    'official_creatures'
  )),
  row_key text NOT NULL,
  op text NOT NULL CHECK (op IN ('insert', 'update', 'delete')),
  base_row jsonb,
  proposed_row jsonb,
  before_row jsonb,
  after_row jsonb,
  revision integer NOT NULL DEFAULT 1,
  prepared_by uuid,
  prepared_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (release_version, table_name, row_key)
);

CREATE TABLE private.rules_release_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  release_version text NOT NULL REFERENCES public.rules_releases(version),
  event text NOT NULL CHECK (event IN (
    'created', 'prepared', 'change_dropped', 'submitted', 'approved',
    'rejected', 'returned', 'released', 'withdrawn', 'discarded'
  )),
  actor uuid,
  at timestamptz NOT NULL DEFAULT now(),
  detail jsonb
);

CREATE TABLE private.rules_release_apply (
  txid bigint PRIMARY KEY
);

COMMENT ON TABLE private.rules_release_changes IS
  'Private prep snapshots for an open rules release. Not a gameplay JSONB column.';
COMMENT ON TABLE private.rules_release_events IS
  'Append-only audit log for the rules release workspace.';
COMMENT ON TABLE private.rules_release_apply IS
  'Per-transaction marker that a release RPC is writing rules_releases. Keep the row through COMMIT.';

ALTER TABLE private.rules_release_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.rules_release_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.rules_release_apply ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.rules_release_changes FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE private.rules_release_events FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE private.rules_release_apply FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.rules_release_events_append_only() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = ''
    AS $$
BEGIN
  RAISE EXCEPTION 'RULES_RELEASE_STATE: rules_release_events is append-only'
    USING ERRCODE = 'PGR02';
END;
$$;

CREATE TRIGGER rules_release_events_append_only
  BEFORE UPDATE OR DELETE ON private.rules_release_events
  FOR EACH ROW EXECUTE FUNCTION private.rules_release_events_append_only();

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.rules_releases FROM service_role;
GRANT SELECT ON public.rules_releases TO service_role;

-- ---------------------------------------------------------------------------
-- Private helpers
-- ---------------------------------------------------------------------------
CREATE FUNCTION private.rules_in_release() RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM private.rules_release_apply
    WHERE txid = txid_current()
  );
$$;

CREATE FUNCTION private.rules_row_content(p_table text, p_row jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    IMMUTABLE
    SET search_path = ''
    AS $$
DECLARE
  result jsonb;
  payload jsonb;
BEGIN
  IF p_row IS NULL THEN
    RETURN NULL;
  END IF;

  result := p_row
    - 'image_id' - 'image_url' - 'catalog_listing' - 'source' - 'sources'
    - 'created_at' - 'updated_at' - 'rules_version'
    - 'createdAt' - 'updatedAt' - 'syncMeta';

  IF result ? 'payload' AND jsonb_typeof(result -> 'payload') = 'object' THEN
    payload := (result -> 'payload') - 'createdAt' - 'updatedAt' - 'syncMeta';
    result := jsonb_set(result, '{payload}', payload, true);
  END IF;

  IF p_table = 'core_rules' AND result ? 'data' AND jsonb_typeof(result -> 'data') = 'object' THEN
    payload := (result -> 'data') - 'createdAt' - 'updatedAt' - 'syncMeta';
    result := jsonb_set(result, '{data}', payload, true);
  END IF;

  RETURN result;
END;
$$;

CREATE FUNCTION private.rules_release_require_admin(p_actor uuid) RETURNS void
    LANGUAGE plpgsql
    STABLE
    SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE id = p_actor::text
      AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: admin required'
      USING ERRCODE = 'PGR02';
  END IF;
END;
$$;

CREATE FUNCTION private.rules_release_mark() RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
  INSERT INTO private.rules_release_apply (txid)
  VALUES (txid_current())
  ON CONFLICT (txid) DO NOTHING;
END;
$$;

CREATE FUNCTION private.rules_release_mark_apply_live() RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
  PERFORM private.rules_release_mark();
  INSERT INTO private.rules_guard_bypass (txid)
  VALUES (txid_current())
  ON CONFLICT (txid) DO NOTHING;
END;
$$;

CREATE FUNCTION private.rules_release_table(p_table text) RETURNS text
    LANGUAGE plpgsql
    IMMUTABLE
    SET search_path = ''
    AS $$
BEGIN
  CASE p_table
    WHEN 'core_rules' THEN RETURN 'core_rules';
    WHEN 'codex_archetypes' THEN RETURN 'codex_archetypes';
    WHEN 'codex_archetype_levels' THEN RETURN 'codex_archetype_levels';
    WHEN 'codex_creature_feats' THEN RETURN 'codex_creature_feats';
    WHEN 'codex_equipment' THEN RETURN 'codex_equipment';
    WHEN 'codex_feats' THEN RETURN 'codex_feats';
    WHEN 'codex_parts' THEN RETURN 'codex_parts';
    WHEN 'codex_properties' THEN RETURN 'codex_properties';
    WHEN 'codex_skills' THEN RETURN 'codex_skills';
    WHEN 'codex_species' THEN RETURN 'codex_species';
    WHEN 'codex_traits' THEN RETURN 'codex_traits';
    WHEN 'official_powers' THEN RETURN 'official_powers';
    WHEN 'official_techniques' THEN RETURN 'official_techniques';
    WHEN 'official_empowered_techniques' THEN RETURN 'official_empowered_techniques';
    WHEN 'official_items' THEN RETURN 'official_items';
    WHEN 'official_enhanced_items' THEN RETURN 'official_enhanced_items';
    WHEN 'official_creatures' THEN RETURN 'official_creatures';
    ELSE
      RAISE EXCEPTION 'RULES_RELEASE_STATE: unknown table'
        USING ERRCODE = 'PGR02';
  END CASE;
END;
$$;

CREATE FUNCTION private.rules_release_retired_table(p_table text) RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    SET search_path = ''
    AS $$
  SELECT p_table IN (
    'codex_archetypes',
    'codex_creature_feats',
    'codex_equipment',
    'codex_feats',
    'codex_parts',
    'codex_properties',
    'codex_skills',
    'codex_species',
    'codex_traits',
    'official_powers',
    'official_techniques',
    'official_empowered_techniques',
    'official_items',
    'official_creatures'
  );
$$;

CREATE FUNCTION private.rules_release_column_names(p_table text) RETURNS text[]
    LANGUAGE sql
    STABLE
    SET search_path = ''
    AS $$
  SELECT coalesce(array_agg(a.attname ORDER BY a.attname), ARRAY[]::text[])
  FROM pg_catalog.pg_attribute a
  JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = p_table
    AND a.attnum > 0
    AND NOT a.attisdropped;
$$;

CREATE FUNCTION private.rules_release_live_row(p_table text, p_row_key text) RETURNS jsonb
    LANGUAGE plpgsql
    STABLE
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_table text := private.rules_release_table(p_table);
  v_row jsonb;
  v_arch text;
  v_level integer;
BEGIN
  CASE v_table
    WHEN 'core_rules' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.core_rules t
      WHERE t.id::text = p_row_key;
    WHEN 'codex_archetypes' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.codex_archetypes t
      WHERE t.id::text = p_row_key;
    WHEN 'codex_archetype_levels' THEN
      v_arch := split_part(p_row_key, ':', 1);
      v_level := split_part(p_row_key, ':', 2)::integer;
      SELECT to_jsonb(l) INTO v_row
      FROM public.codex_archetype_levels l
      WHERE l.archetype_id = v_arch
        AND l.level = v_level;
    WHEN 'codex_creature_feats' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.codex_creature_feats t
      WHERE t.id::text = p_row_key;
    WHEN 'codex_equipment' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.codex_equipment t
      WHERE t.id::text = p_row_key;
    WHEN 'codex_feats' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.codex_feats t
      WHERE t.id::text = p_row_key;
    WHEN 'codex_parts' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.codex_parts t
      WHERE t.id::text = p_row_key;
    WHEN 'codex_properties' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.codex_properties t
      WHERE t.id::text = p_row_key;
    WHEN 'codex_skills' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.codex_skills t
      WHERE t.id::text = p_row_key;
    WHEN 'codex_species' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.codex_species t
      WHERE t.id::text = p_row_key;
    WHEN 'codex_traits' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.codex_traits t
      WHERE t.id::text = p_row_key;
    WHEN 'official_powers' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.official_powers t
      WHERE t.id::text = p_row_key;
    WHEN 'official_techniques' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.official_techniques t
      WHERE t.id::text = p_row_key;
    WHEN 'official_empowered_techniques' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.official_empowered_techniques t
      WHERE t.id::text = p_row_key;
    WHEN 'official_items' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.official_items t
      WHERE t.id::text = p_row_key;
    WHEN 'official_enhanced_items' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.official_enhanced_items t
      WHERE t.id::text = p_row_key;
    WHEN 'official_creatures' THEN
      SELECT to_jsonb(t) INTO v_row
      FROM public.official_creatures t
      WHERE t.id::text = p_row_key;
    ELSE
      RAISE EXCEPTION 'RULES_RELEASE_STATE: unknown table %', p_table
        USING ERRCODE = 'PGR02';
  END CASE;
  RETURN v_row;
END;
$$;

CREATE FUNCTION private.rules_release_proposed_key(p_table text, p_proposed jsonb) RETURNS text
    LANGUAGE plpgsql
    IMMUTABLE
    SET search_path = ''
    AS $$
BEGIN
  IF p_table = 'codex_archetype_levels' THEN
    RETURN (p_proposed ->> 'archetype_id') || ':' || (p_proposed ->> 'level');
  END IF;
  RETURN p_proposed ->> 'id';
END;
$$;

CREATE FUNCTION private.rules_release_validate_proposed(p_table text, p_row_key text, p_proposed jsonb) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_table text := private.rules_release_table(p_table);
  v_cols text[];
  v_keys text[];
BEGIN
  IF p_proposed IS NULL OR jsonb_typeof(p_proposed) <> 'object' THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: unknown or missing keys'
      USING ERRCODE = 'PGR02';
  END IF;

  v_cols := private.rules_release_column_names(v_table);
  SELECT coalesce(array_agg(k ORDER BY k), ARRAY[]::text[])
    INTO v_keys
  FROM jsonb_object_keys(p_proposed) AS k;

  IF v_keys IS DISTINCT FROM v_cols THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: unknown or missing keys'
      USING ERRCODE = 'PGR02';
  END IF;

  IF private.rules_release_proposed_key(v_table, p_proposed) IS DISTINCT FROM p_row_key THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: row key mismatch'
      USING ERRCODE = 'PGR02';
  END IF;

  BEGIN
    CASE v_table
      WHEN 'core_rules' THEN
        PERFORM jsonb_populate_record(NULL::public.core_rules, p_proposed);
      WHEN 'codex_archetypes' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_archetypes, p_proposed);
      WHEN 'codex_archetype_levels' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_archetype_levels, p_proposed);
      WHEN 'codex_creature_feats' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_creature_feats, p_proposed);
      WHEN 'codex_equipment' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_equipment, p_proposed);
      WHEN 'codex_feats' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_feats, p_proposed);
      WHEN 'codex_parts' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_parts, p_proposed);
      WHEN 'codex_properties' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_properties, p_proposed);
      WHEN 'codex_skills' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_skills, p_proposed);
      WHEN 'codex_species' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_species, p_proposed);
      WHEN 'codex_traits' THEN
        PERFORM jsonb_populate_record(NULL::public.codex_traits, p_proposed);
      WHEN 'official_powers' THEN
        PERFORM jsonb_populate_record(NULL::public.official_powers, p_proposed);
      WHEN 'official_techniques' THEN
        PERFORM jsonb_populate_record(NULL::public.official_techniques, p_proposed);
      WHEN 'official_empowered_techniques' THEN
        PERFORM jsonb_populate_record(NULL::public.official_empowered_techniques, p_proposed);
      WHEN 'official_items' THEN
        PERFORM jsonb_populate_record(NULL::public.official_items, p_proposed);
      WHEN 'official_enhanced_items' THEN
        PERFORM jsonb_populate_record(NULL::public.official_enhanced_items, p_proposed);
      WHEN 'official_creatures' THEN
        PERFORM jsonb_populate_record(NULL::public.official_creatures, p_proposed);
      ELSE
        RAISE EXCEPTION 'RULES_RELEASE_STATE: unknown table %', p_table
          USING ERRCODE = 'PGR02';
    END CASE;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: invalid row values'
      USING ERRCODE = 'PGR02';
  END;
END;
$$;

CREATE FUNCTION private.rules_release_lock_draft(p_version text) RETURNS public.rules_releases
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_row public.rules_releases;
BEGIN
  SELECT * INTO v_row
  FROM public.rules_releases
  WHERE version = p_version
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: release not found'
      USING ERRCODE = 'PGR02';
  END IF;

  IF v_row.status IS DISTINCT FROM 'draft' OR v_row.discarded_at IS NOT NULL THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: release is not an open draft'
      USING ERRCODE = 'PGR02';
  END IF;

  RETURN v_row;
END;
$$;

CREATE FUNCTION private.rules_release_reset_if_reviewed(p_version text) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_state text;
BEGIN
  SELECT review_state INTO v_state
  FROM public.rules_releases
  WHERE version = p_version;

  IF v_state IN ('submitted', 'approved') THEN
    PERFORM private.rules_release_mark();
    UPDATE public.rules_releases
      SET review_state = 'preparing',
          approved_by = NULL,
          approved_at = NULL
      WHERE version = p_version;
  END IF;
END;
$$;

CREATE FUNCTION private.rules_release_numeric_diff(p_version text) RETURNS integer
    LANGUAGE plpgsql
    STABLE
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  rec private.rules_release_changes;
  v_count integer := 0;
  v_base jsonb;
  v_proposed jsonb;
BEGIN
  FOR rec IN
    SELECT *
    FROM private.rules_release_changes
    WHERE release_version = p_version
  LOOP
    IF rec.table_name = 'codex_archetype_levels' THEN
      IF rec.op = 'insert' THEN
        CONTINUE;
      ELSIF rec.op = 'delete' THEN
        v_count := v_count + 1;
      ELSIF rec.op = 'update' THEN
        IF public.rules_mechanical_projection('codex_archetype_levels', rec.base_row)
           IS DISTINCT FROM public.rules_mechanical_projection('codex_archetype_levels', rec.proposed_row) THEN
          v_count := v_count + 1;
        END IF;
      END IF;
      CONTINUE;
    END IF;

    IF rec.op = 'insert' THEN
      CONTINUE;
    ELSIF rec.op = 'delete' THEN
      v_count := v_count + 1;
    ELSIF rec.op = 'update' THEN
      v_base := rec.base_row;
      v_proposed := rec.proposed_row;
      IF public.rules_mechanical_projection(rec.table_name, v_base)
         IS DISTINCT FROM public.rules_mechanical_projection(rec.table_name, v_proposed) THEN
        v_count := v_count + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$$;

CREATE FUNCTION private.rules_release_col_list(p_cols text[]) RETURNS text
    LANGUAGE sql
    IMMUTABLE
    SET search_path = ''
    AS $$
  SELECT string_agg(format('%I', c), ', ')
  FROM unnest(p_cols) AS c;
$$;

CREATE FUNCTION private.rules_release_insert_cols(p_table text) RETURNS text[]
    LANGUAGE sql
    STABLE
    SET search_path = ''
    AS $$
  SELECT coalesce(array_agg(a.attname ORDER BY a.attnum), ARRAY[]::text[])
  FROM pg_catalog.pg_attribute a
  JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = p_table
    AND a.attnum > 0
    AND NOT a.attisdropped
    AND a.attname NOT IN ('created_at', 'updated_at', 'rules_version')
    AND NOT (p_table = 'codex_archetype_levels' AND a.attname = 'id');
$$;

CREATE FUNCTION private.rules_release_content_cols(p_table text) RETURNS text[]
    LANGUAGE sql
    STABLE
    SET search_path = ''
    AS $$
  SELECT coalesce(array_agg(a.attname ORDER BY a.attnum), ARRAY[]::text[])
  FROM pg_catalog.pg_attribute a
  JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = p_table
    AND a.attnum > 0
    AND NOT a.attisdropped
    AND a.attname <> 'id'
    AND NOT (p_table = 'codex_archetype_levels' AND a.attname IN ('archetype_id', 'level'))
    AND a.attname NOT IN (
      'image_id', 'image_url', 'catalog_listing', 'source', 'sources',
      'created_at', 'updated_at', 'rules_version'
    );
$$;

CREATE FUNCTION private.rules_release_null_missing_image(p_row jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    STABLE
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_row jsonb := p_row;
  v_image uuid;
BEGIN
  IF v_row IS NULL THEN
    RETURN NULL;
  END IF;
  IF v_row ? 'image_id' AND v_row ->> 'image_id' IS NOT NULL THEN
    BEGIN
      v_image := (v_row ->> 'image_id')::uuid;
    EXCEPTION WHEN others THEN
      v_image := NULL;
    END;
    IF v_image IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.realms_images WHERE id = v_image
    ) THEN
      IF v_row ? 'image_id' THEN
        v_row := jsonb_set(v_row, '{image_id}', 'null'::jsonb, true);
      END IF;
      IF v_row ? 'image_url' THEN
        v_row := jsonb_set(v_row, '{image_url}', 'null'::jsonb, true);
      END IF;
    END IF;
  END IF;
  RETURN v_row;
END;
$$;

CREATE FUNCTION private.rules_release_insert_row(p_table text, p_row jsonb) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_table text := private.rules_release_table(p_table);
  v_row jsonb := private.rules_release_null_missing_image(p_row);
BEGIN
  CASE v_table
    WHEN 'core_rules' THEN
      INSERT INTO public.core_rules (id, data)
      SELECT id, data
      FROM jsonb_populate_record(NULL::public.core_rules, v_row);
    WHEN 'codex_archetypes' THEN
      INSERT INTO public.codex_archetypes (id, name, type, description, archetype_ability, secondary_ability, power_prof_start, martial_prof_start, power_prof_level5, martial_prof_level5, path_data, level1_feats, level1_skills, level1_powers, level1_techniques, level1_armaments, level1_equipment, level1_remove_feats, level1_remove_powers, level1_remove_techniques, level1_remove_armaments, level1_notes, level1_recommend_unarmed_prowess, level1_guidance_groups, level1_recommended_abilities, level1_loadouts, level1_innate_powers, source, sources)
      SELECT id, name, type, description, archetype_ability, secondary_ability, power_prof_start, martial_prof_start, power_prof_level5, martial_prof_level5, path_data, level1_feats, level1_skills, level1_powers, level1_techniques, level1_armaments, level1_equipment, level1_remove_feats, level1_remove_powers, level1_remove_techniques, level1_remove_armaments, level1_notes, level1_recommend_unarmed_prowess, level1_guidance_groups, level1_recommended_abilities, level1_loadouts, level1_innate_powers, source, sources
      FROM jsonb_populate_record(NULL::public.codex_archetypes, v_row);
    WHEN 'codex_archetype_levels' THEN
      INSERT INTO public.codex_archetype_levels (archetype_id, level, feats, skills, powers, techniques, armaments, equipment, remove_feats, remove_powers, remove_techniques, remove_armaments, notes)
      SELECT archetype_id, level, feats, skills, powers, techniques, armaments, equipment, remove_feats, remove_powers, remove_techniques, remove_armaments, notes
      FROM jsonb_populate_record(NULL::public.codex_archetype_levels, v_row);
    WHEN 'codex_creature_feats' THEN
      INSERT INTO public.codex_creature_feats (id, name, description, feat_points, feat_lvl, lvl_req, mechanic, source, sources, base_feat_id, category)
      SELECT id, name, description, feat_points, feat_lvl, lvl_req, mechanic, source, sources, base_feat_id, category
      FROM jsonb_populate_record(NULL::public.codex_creature_feats, v_row);
    WHEN 'codex_equipment' THEN
      INSERT INTO public.codex_equipment (id, name, description, category, currency, rarity, image_id, image_url, source, sources)
      SELECT id, name, description, category, currency, rarity, image_id, image_url, source, sources
      FROM jsonb_populate_record(NULL::public.codex_equipment, v_row);
    WHEN 'codex_feats' THEN
      INSERT INTO public.codex_feats (id, name, description, req_desc, ability_req, abil_req_val, skill_req, skill_req_val, feat_cat_req, pow_abil_req, mart_abil_req, pow_prof_req, mart_prof_req, speed_req, feat_lvl, lvl_req, uses_per_rec, rec_period, category, ability, tags, char_feat, state_feat, base_feat_id, source, sources)
      SELECT id, name, description, req_desc, ability_req, abil_req_val, skill_req, skill_req_val, feat_cat_req, pow_abil_req, mart_abil_req, pow_prof_req, mart_prof_req, speed_req, feat_lvl, lvl_req, uses_per_rec, rec_period, category, ability, tags, char_feat, state_feat, base_feat_id, source, sources
      FROM jsonb_populate_record(NULL::public.codex_feats, v_row);
    WHEN 'codex_parts' THEN
      INSERT INTO public.codex_parts (id, name, description, category, base_en, base_tp, op_1_desc, op_1_en, op_1_tp, op_2_desc, op_2_en, op_2_tp, op_3_desc, op_3_en, op_3_tp, type, mechanic, percentage, duration, defense, source, sources)
      SELECT id, name, description, category, base_en, base_tp, op_1_desc, op_1_en, op_1_tp, op_2_desc, op_2_en, op_2_tp, op_3_desc, op_3_en, op_3_tp, type, mechanic, percentage, duration, defense, source, sources
      FROM jsonb_populate_record(NULL::public.codex_parts, v_row);
    WHEN 'codex_properties' THEN
      INSERT INTO public.codex_properties (id, name, description, base_ip, base_tp, base_c, op_1_desc, op_1_ip, op_1_tp, op_1_c, type, mechanic, source, sources)
      SELECT id, name, description, base_ip, base_tp, base_c, op_1_desc, op_1_ip, op_1_tp, op_1_c, type, mechanic, source, sources
      FROM jsonb_populate_record(NULL::public.codex_properties, v_row);
    WHEN 'codex_skills' THEN
      INSERT INTO public.codex_skills (id, name, description, ability, base_skill, success_desc, failure_desc, ds_calc, craft_failure_desc, craft_success_desc, source, sources)
      SELECT id, name, description, ability, base_skill, success_desc, failure_desc, ds_calc, craft_failure_desc, craft_success_desc, source, sources
      FROM jsonb_populate_record(NULL::public.codex_skills, v_row);
    WHEN 'codex_species' THEN
      INSERT INTO public.codex_species (id, name, description, type, sizes, skills, species_traits, ancestry_traits, flaws, characteristics, ave_hgt_cm, ave_wgt_kg, adulthood_lifespan, languages, is_starter, image_url, image_id, catalog_listing, source, sources)
      SELECT id, name, description, type, sizes, skills, species_traits, ancestry_traits, flaws, characteristics, ave_hgt_cm, ave_wgt_kg, adulthood_lifespan, languages, is_starter, image_url, image_id, catalog_listing, source, sources
      FROM jsonb_populate_record(NULL::public.codex_species, v_row);
    WHEN 'codex_traits' THEN
      INSERT INTO public.codex_traits (id, name, description, uses_per_rec, rec_period, flaw, characteristic, option_trait_ids, source, sources)
      SELECT id, name, description, uses_per_rec, rec_period, flaw, characteristic, option_trait_ids, source, sources
      FROM jsonb_populate_record(NULL::public.codex_traits, v_row);
    WHEN 'official_powers' THEN
      INSERT INTO public.official_powers (id, name, description, action_type, is_reaction, innate, payload, range_steps, duration_type, duration_value, area_type, area_level, damage, image_id, image_url, catalog_listing)
      SELECT id, name, description, action_type, is_reaction, innate, payload, range_steps, duration_type, duration_value, area_type, area_level, damage, image_id, image_url, catalog_listing
      FROM jsonb_populate_record(NULL::public.official_powers, v_row);
    WHEN 'official_techniques' THEN
      INSERT INTO public.official_techniques (id, name, description, action_type, payload, range_steps, duration_type, duration_value, damage, image_id, image_url, catalog_listing)
      SELECT id, name, description, action_type, payload, range_steps, duration_type, duration_value, damage, image_id, image_url, catalog_listing
      FROM jsonb_populate_record(NULL::public.official_techniques, v_row);
    WHEN 'official_empowered_techniques' THEN
      INSERT INTO public.official_empowered_techniques (id, name, description, action_type, payload, range_steps, duration_type, duration_value, damage, image_id, image_url, catalog_listing)
      SELECT id, name, description, action_type, payload, range_steps, duration_type, duration_value, damage, image_id, image_url, catalog_listing
      FROM jsonb_populate_record(NULL::public.official_empowered_techniques, v_row);
    WHEN 'official_items' THEN
      INSERT INTO public.official_items (id, name, description, type, rarity, armor_value, damage_reduction, payload, range_steps, is_two_handed, ability_requirement, costs, damage, properties, agility_reduction, critical_range_increase, shield_dr, shield_damage, image_url, image_id, catalog_listing)
      SELECT id, name, description, type, rarity, armor_value, damage_reduction, payload, range_steps, is_two_handed, ability_requirement, costs, damage, properties, agility_reduction, critical_range_increase, shield_dr, shield_damage, image_url, image_id, catalog_listing
      FROM jsonb_populate_record(NULL::public.official_items, v_row);
    WHEN 'official_enhanced_items' THEN
      INSERT INTO public.official_enhanced_items (id, name, description, currency_cost, rarity, base_item_source, base_item_id, base_item_name, base_item_description, power_source, power_id, power_name, uses_type, uses_count, payload, catalog_listing)
      SELECT id, name, description, currency_cost, rarity, base_item_source, base_item_id, base_item_name, base_item_description, power_source, power_id, power_name, uses_type, uses_count, payload, catalog_listing
      FROM jsonb_populate_record(NULL::public.official_enhanced_items, v_row);
    WHEN 'official_creatures' THEN
      INSERT INTO public.official_creatures (id, name, description, level, type, size, hit_points, energy_points, payload, image_id, image_url, catalog_listing)
      SELECT id, name, description, level, type, size, hit_points, energy_points, payload, image_id, image_url, catalog_listing
      FROM jsonb_populate_record(NULL::public.official_creatures, v_row);
    ELSE
      RAISE EXCEPTION 'RULES_RELEASE_STATE: unknown table %', p_table
        USING ERRCODE = 'PGR02';
  END CASE;
END;
$$;

CREATE FUNCTION private.rules_release_update_row(p_table text, p_row jsonb) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_table text := private.rules_release_table(p_table);
  v_count integer;
BEGIN
  CASE v_table
    WHEN 'core_rules' THEN
      UPDATE public.core_rules t
      SET data = r.data, updated_at = now()
      FROM jsonb_populate_record(NULL::public.core_rules, p_row) r
      WHERE t.id = r.id;
    WHEN 'codex_archetypes' THEN
      UPDATE public.codex_archetypes t
      SET name = r.name, type = r.type, description = r.description, archetype_ability = r.archetype_ability, secondary_ability = r.secondary_ability, power_prof_start = r.power_prof_start, martial_prof_start = r.martial_prof_start, power_prof_level5 = r.power_prof_level5, martial_prof_level5 = r.martial_prof_level5, path_data = r.path_data, level1_feats = r.level1_feats, level1_skills = r.level1_skills, level1_powers = r.level1_powers, level1_techniques = r.level1_techniques, level1_armaments = r.level1_armaments, level1_equipment = r.level1_equipment, level1_remove_feats = r.level1_remove_feats, level1_remove_powers = r.level1_remove_powers, level1_remove_techniques = r.level1_remove_techniques, level1_remove_armaments = r.level1_remove_armaments, level1_notes = r.level1_notes, level1_recommend_unarmed_prowess = r.level1_recommend_unarmed_prowess, level1_guidance_groups = r.level1_guidance_groups, level1_recommended_abilities = r.level1_recommended_abilities, level1_loadouts = r.level1_loadouts, level1_innate_powers = r.level1_innate_powers
      FROM jsonb_populate_record(NULL::public.codex_archetypes, p_row) r
      WHERE t.id = r.id;
    WHEN 'codex_archetype_levels' THEN
      UPDATE public.codex_archetype_levels t
      SET feats = r.feats, skills = r.skills, powers = r.powers, techniques = r.techniques, armaments = r.armaments, equipment = r.equipment, remove_feats = r.remove_feats, remove_powers = r.remove_powers, remove_techniques = r.remove_techniques, remove_armaments = r.remove_armaments, notes = r.notes
      FROM jsonb_populate_record(NULL::public.codex_archetype_levels, p_row) r
      WHERE t.archetype_id = r.archetype_id AND t.level = r.level;
    WHEN 'codex_creature_feats' THEN
      UPDATE public.codex_creature_feats t
      SET name = r.name, description = r.description, feat_points = r.feat_points, feat_lvl = r.feat_lvl, lvl_req = r.lvl_req, mechanic = r.mechanic, base_feat_id = r.base_feat_id, category = r.category
      FROM jsonb_populate_record(NULL::public.codex_creature_feats, p_row) r
      WHERE t.id = r.id;
    WHEN 'codex_equipment' THEN
      UPDATE public.codex_equipment t
      SET name = r.name, description = r.description, category = r.category, currency = r.currency, rarity = r.rarity
      FROM jsonb_populate_record(NULL::public.codex_equipment, p_row) r
      WHERE t.id = r.id;
    WHEN 'codex_feats' THEN
      UPDATE public.codex_feats t
      SET name = r.name, description = r.description, req_desc = r.req_desc, ability_req = r.ability_req, abil_req_val = r.abil_req_val, skill_req = r.skill_req, skill_req_val = r.skill_req_val, feat_cat_req = r.feat_cat_req, pow_abil_req = r.pow_abil_req, mart_abil_req = r.mart_abil_req, pow_prof_req = r.pow_prof_req, mart_prof_req = r.mart_prof_req, speed_req = r.speed_req, feat_lvl = r.feat_lvl, lvl_req = r.lvl_req, uses_per_rec = r.uses_per_rec, rec_period = r.rec_period, category = r.category, ability = r.ability, tags = r.tags, char_feat = r.char_feat, state_feat = r.state_feat, base_feat_id = r.base_feat_id
      FROM jsonb_populate_record(NULL::public.codex_feats, p_row) r
      WHERE t.id = r.id;
    WHEN 'codex_parts' THEN
      UPDATE public.codex_parts t
      SET name = r.name, description = r.description, category = r.category, base_en = r.base_en, base_tp = r.base_tp, op_1_desc = r.op_1_desc, op_1_en = r.op_1_en, op_1_tp = r.op_1_tp, op_2_desc = r.op_2_desc, op_2_en = r.op_2_en, op_2_tp = r.op_2_tp, op_3_desc = r.op_3_desc, op_3_en = r.op_3_en, op_3_tp = r.op_3_tp, type = r.type, mechanic = r.mechanic, percentage = r.percentage, duration = r.duration, defense = r.defense
      FROM jsonb_populate_record(NULL::public.codex_parts, p_row) r
      WHERE t.id = r.id;
    WHEN 'codex_properties' THEN
      UPDATE public.codex_properties t
      SET name = r.name, description = r.description, base_ip = r.base_ip, base_tp = r.base_tp, base_c = r.base_c, op_1_desc = r.op_1_desc, op_1_ip = r.op_1_ip, op_1_tp = r.op_1_tp, op_1_c = r.op_1_c, type = r.type, mechanic = r.mechanic
      FROM jsonb_populate_record(NULL::public.codex_properties, p_row) r
      WHERE t.id = r.id;
    WHEN 'codex_skills' THEN
      UPDATE public.codex_skills t
      SET name = r.name, description = r.description, ability = r.ability, base_skill = r.base_skill, success_desc = r.success_desc, failure_desc = r.failure_desc, ds_calc = r.ds_calc, craft_failure_desc = r.craft_failure_desc, craft_success_desc = r.craft_success_desc
      FROM jsonb_populate_record(NULL::public.codex_skills, p_row) r
      WHERE t.id = r.id;
    WHEN 'codex_species' THEN
      UPDATE public.codex_species t
      SET name = r.name, description = r.description, type = r.type, sizes = r.sizes, skills = r.skills, species_traits = r.species_traits, ancestry_traits = r.ancestry_traits, flaws = r.flaws, characteristics = r.characteristics, ave_hgt_cm = r.ave_hgt_cm, ave_wgt_kg = r.ave_wgt_kg, adulthood_lifespan = r.adulthood_lifespan, languages = r.languages, is_starter = r.is_starter
      FROM jsonb_populate_record(NULL::public.codex_species, p_row) r
      WHERE t.id = r.id;
    WHEN 'codex_traits' THEN
      UPDATE public.codex_traits t
      SET name = r.name, description = r.description, uses_per_rec = r.uses_per_rec, rec_period = r.rec_period, flaw = r.flaw, characteristic = r.characteristic, option_trait_ids = r.option_trait_ids
      FROM jsonb_populate_record(NULL::public.codex_traits, p_row) r
      WHERE t.id = r.id;
    WHEN 'official_powers' THEN
      UPDATE public.official_powers t
      SET name = r.name, description = r.description, action_type = r.action_type, is_reaction = r.is_reaction, innate = r.innate, payload = r.payload, range_steps = r.range_steps, duration_type = r.duration_type, duration_value = r.duration_value, area_type = r.area_type, area_level = r.area_level, damage = r.damage, updated_at = now()
      FROM jsonb_populate_record(NULL::public.official_powers, p_row) r
      WHERE t.id = r.id;
    WHEN 'official_techniques' THEN
      UPDATE public.official_techniques t
      SET name = r.name, description = r.description, action_type = r.action_type, payload = r.payload, range_steps = r.range_steps, duration_type = r.duration_type, duration_value = r.duration_value, damage = r.damage, updated_at = now()
      FROM jsonb_populate_record(NULL::public.official_techniques, p_row) r
      WHERE t.id = r.id;
    WHEN 'official_empowered_techniques' THEN
      UPDATE public.official_empowered_techniques t
      SET name = r.name, description = r.description, action_type = r.action_type, payload = r.payload, range_steps = r.range_steps, duration_type = r.duration_type, duration_value = r.duration_value, damage = r.damage, updated_at = now()
      FROM jsonb_populate_record(NULL::public.official_empowered_techniques, p_row) r
      WHERE t.id = r.id;
    WHEN 'official_items' THEN
      UPDATE public.official_items t
      SET name = r.name, description = r.description, type = r.type, rarity = r.rarity, armor_value = r.armor_value, damage_reduction = r.damage_reduction, payload = r.payload, range_steps = r.range_steps, is_two_handed = r.is_two_handed, ability_requirement = r.ability_requirement, costs = r.costs, damage = r.damage, properties = r.properties, agility_reduction = r.agility_reduction, critical_range_increase = r.critical_range_increase, shield_dr = r.shield_dr, shield_damage = r.shield_damage, updated_at = now()
      FROM jsonb_populate_record(NULL::public.official_items, p_row) r
      WHERE t.id = r.id;
    WHEN 'official_enhanced_items' THEN
      UPDATE public.official_enhanced_items t
      SET name = r.name, description = r.description, currency_cost = r.currency_cost, rarity = r.rarity, base_item_source = r.base_item_source, base_item_id = r.base_item_id, base_item_name = r.base_item_name, base_item_description = r.base_item_description, power_source = r.power_source, power_id = r.power_id, power_name = r.power_name, uses_type = r.uses_type, uses_count = r.uses_count, payload = r.payload
      FROM jsonb_populate_record(NULL::public.official_enhanced_items, p_row) r
      WHERE t.id = r.id;
    WHEN 'official_creatures' THEN
      UPDATE public.official_creatures t
      SET name = r.name, description = r.description, level = r.level, type = r.type, size = r.size, hit_points = r.hit_points, energy_points = r.energy_points, payload = r.payload, updated_at = now()
      FROM jsonb_populate_record(NULL::public.official_creatures, p_row) r
      WHERE t.id = r.id;
    ELSE
      RAISE EXCEPTION 'RULES_RELEASE_STATE: unknown table %', p_table
        USING ERRCODE = 'PGR02';
  END CASE;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: update missed live row'
      USING ERRCODE = 'PGR02';
  END IF;
END;
$$;

CREATE FUNCTION private.rules_release_delete_row(p_table text, p_row_key text) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_table text := private.rules_release_table(p_table);
  v_count integer;
  v_arch text;
  v_level integer;
BEGIN
  CASE v_table
    WHEN 'core_rules' THEN
      DELETE FROM public.core_rules WHERE id::text = p_row_key;
    WHEN 'codex_archetypes' THEN
      DELETE FROM public.codex_archetypes WHERE id::text = p_row_key;
    WHEN 'codex_archetype_levels' THEN
      v_arch := split_part(p_row_key, ':', 1);
      v_level := split_part(p_row_key, ':', 2)::integer;
      DELETE FROM public.codex_archetype_levels
      WHERE archetype_id = v_arch AND level = v_level;
    WHEN 'codex_creature_feats' THEN
      DELETE FROM public.codex_creature_feats WHERE id::text = p_row_key;
    WHEN 'codex_equipment' THEN
      DELETE FROM public.codex_equipment WHERE id::text = p_row_key;
    WHEN 'codex_feats' THEN
      DELETE FROM public.codex_feats WHERE id::text = p_row_key;
    WHEN 'codex_parts' THEN
      DELETE FROM public.codex_parts WHERE id::text = p_row_key;
    WHEN 'codex_properties' THEN
      DELETE FROM public.codex_properties WHERE id::text = p_row_key;
    WHEN 'codex_skills' THEN
      DELETE FROM public.codex_skills WHERE id::text = p_row_key;
    WHEN 'codex_species' THEN
      DELETE FROM public.codex_species WHERE id::text = p_row_key;
    WHEN 'codex_traits' THEN
      DELETE FROM public.codex_traits WHERE id::text = p_row_key;
    WHEN 'official_powers' THEN
      DELETE FROM public.official_powers WHERE id::text = p_row_key;
    WHEN 'official_techniques' THEN
      DELETE FROM public.official_techniques WHERE id::text = p_row_key;
    WHEN 'official_empowered_techniques' THEN
      DELETE FROM public.official_empowered_techniques WHERE id::text = p_row_key;
    WHEN 'official_items' THEN
      DELETE FROM public.official_items WHERE id::text = p_row_key;
    WHEN 'official_enhanced_items' THEN
      DELETE FROM public.official_enhanced_items WHERE id::text = p_row_key;
    WHEN 'official_creatures' THEN
      DELETE FROM public.official_creatures WHERE id::text = p_row_key;
    ELSE
      RAISE EXCEPTION 'RULES_RELEASE_STATE: unknown table %', p_table
        USING ERRCODE = 'PGR02';
  END CASE;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: delete missed live row'
      USING ERRCODE = 'PGR02';
  END IF;
END;
$$;

CREATE FUNCTION private.rules_release_rewrite_levels(p_archetype_id text, p_rows jsonb) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
  DELETE FROM public.codex_archetype_levels WHERE archetype_id = p_archetype_id;
  IF p_rows IS NOT NULL AND jsonb_typeof(p_rows) = 'array' AND jsonb_array_length(p_rows) > 0 THEN
    INSERT INTO public.codex_archetype_levels (
      archetype_id, level, feats, skills, powers, techniques, armaments, equipment,
      remove_feats, remove_powers, remove_techniques, remove_armaments, notes
    )
    SELECT
      archetype_id, level, feats, skills, powers, techniques, armaments, equipment,
      remove_feats, remove_powers, remove_techniques, remove_armaments, notes
    FROM jsonb_populate_recordset(NULL::public.codex_archetype_levels, p_rows);
  END IF;
END;
$$;

CREATE FUNCTION private.rules_release_capture_cascade_levels(p_version text, p_archetype_id text) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  lvl public.codex_archetype_levels;
  v_key text;
BEGIN
  FOR lvl IN
    SELECT *
    FROM public.codex_archetype_levels
    WHERE archetype_id = p_archetype_id
  LOOP
    v_key := lvl.archetype_id || ':' || lvl.level::text;
    INSERT INTO private.rules_release_changes (
      release_version, table_name, row_key, op, base_row, proposed_row,
      before_row, revision, prepared_by, prepared_at
    ) VALUES (
      p_version, 'codex_archetype_levels', v_key, 'delete', to_jsonb(lvl), NULL,
      to_jsonb(lvl), 1, NULL, now()
    )
    ON CONFLICT (release_version, table_name, row_key) DO UPDATE
      SET before_row = COALESCE(private.rules_release_changes.before_row, EXCLUDED.before_row),
          base_row = COALESCE(private.rules_release_changes.base_row, EXCLUDED.base_row);
  END LOOP;
END;
$$;

CREATE FUNCTION private.rules_release_apply_publish(p_version text, p_actor uuid) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  rec private.rules_release_changes;
  v_arch text;
  v_final jsonb;
  v_live jsonb;
  v_after jsonb;
BEGIN
  -- 1. INSERT new archetype parents
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = p_version
      AND table_name = 'codex_archetypes'
      AND op = 'insert'
    ORDER BY row_key
  LOOP
    v_live := private.rules_release_live_row(rec.table_name, rec.row_key);
    UPDATE private.rules_release_changes
      SET before_row = v_live
      WHERE release_version = p_version
        AND table_name = rec.table_name
        AND row_key = rec.row_key;
    PERFORM private.rules_release_insert_row(rec.table_name, rec.proposed_row);
  END LOOP;

  -- 2. UPDATE existing archetype parents
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = p_version
      AND table_name = 'codex_archetypes'
      AND op = 'update'
    ORDER BY row_key
  LOOP
    v_live := private.rules_release_live_row(rec.table_name, rec.row_key);
    UPDATE private.rules_release_changes
      SET before_row = v_live
      WHERE release_version = p_version
        AND table_name = rec.table_name
        AND row_key = rec.row_key;
    PERFORM private.rules_release_update_row(rec.table_name, rec.proposed_row);
  END LOOP;

  -- 3. Rewrite levels for touched archetypes that are not being deleted
  FOR v_arch IN
    SELECT DISTINCT split_part(c.row_key, ':', 1)
    FROM private.rules_release_changes c
    WHERE c.release_version = p_version
      AND c.table_name = 'codex_archetype_levels'
      AND NOT EXISTS (
        SELECT 1 FROM private.rules_release_changes d
        WHERE d.release_version = p_version
          AND d.table_name = 'codex_archetypes'
          AND d.op = 'delete'
          AND d.row_key = split_part(c.row_key, ':', 1)
      )
    UNION
    SELECT c.row_key
    FROM private.rules_release_changes c
    WHERE c.release_version = p_version
      AND c.table_name = 'codex_archetypes'
      AND c.op IN ('insert', 'update')
    ORDER BY 1
  LOOP
    SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.level), '[]'::jsonb)
      INTO v_final
    FROM public.codex_archetype_levels l
    WHERE l.archetype_id = v_arch;

    -- remove deleted / modified live levels
    SELECT coalesce(jsonb_agg(elem ORDER BY (elem ->> 'level')::int), '[]'::jsonb)
      INTO v_final
    FROM jsonb_array_elements(v_final) elem
    WHERE NOT EXISTS (
      SELECT 1 FROM private.rules_release_changes c
      WHERE c.release_version = p_version
        AND c.table_name = 'codex_archetype_levels'
        AND c.op IN ('delete', 'update')
        AND c.row_key = (elem ->> 'archetype_id') || ':' || (elem ->> 'level')
    );

    -- add inserted / modified proposed levels
    SELECT coalesce(v_final, '[]'::jsonb) || coalesce(jsonb_agg(c.proposed_row ORDER BY c.row_key), '[]'::jsonb)
      INTO v_final
    FROM private.rules_release_changes c
    WHERE c.release_version = p_version
      AND c.table_name = 'codex_archetype_levels'
      AND c.op IN ('insert', 'update')
      AND split_part(c.row_key, ':', 1) = v_arch;

    -- record before_row for staged level changes
    UPDATE private.rules_release_changes c
      SET before_row = private.rules_release_live_row('codex_archetype_levels', c.row_key)
      WHERE c.release_version = p_version
        AND c.table_name = 'codex_archetype_levels'
        AND split_part(c.row_key, ':', 1) = v_arch;

    PERFORM private.rules_release_rewrite_levels(v_arch, v_final);
  END LOOP;

  -- 4. Capture cascade-deleted levels, then 5. DELETE archetype parents
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = p_version
      AND table_name = 'codex_archetypes'
      AND op = 'delete'
    ORDER BY row_key
  LOOP
    v_live := private.rules_release_live_row(rec.table_name, rec.row_key);
    UPDATE private.rules_release_changes
      SET before_row = v_live
      WHERE release_version = p_version
        AND table_name = rec.table_name
        AND row_key = rec.row_key;
    PERFORM private.rules_release_capture_cascade_levels(p_version, rec.row_key);
    PERFORM private.rules_release_delete_row(rec.table_name, rec.row_key);
    IF private.rules_release_retired_table(rec.table_name) THEN
      INSERT INTO public.codex_retired_ids (entity_type, id, retired_by)
      VALUES (rec.table_name, rec.row_key, p_actor::text)
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  -- 6. Other 15 tables
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = p_version
      AND table_name NOT IN ('codex_archetypes', 'codex_archetype_levels')
    ORDER BY table_name, row_key
  LOOP
    v_live := private.rules_release_live_row(rec.table_name, rec.row_key);
    UPDATE private.rules_release_changes
      SET before_row = v_live
      WHERE release_version = p_version
        AND table_name = rec.table_name
        AND row_key = rec.row_key;

    IF rec.op = 'insert' THEN
      PERFORM private.rules_release_insert_row(rec.table_name, rec.proposed_row);
    ELSIF rec.op = 'update' THEN
      PERFORM private.rules_release_update_row(rec.table_name, rec.proposed_row);
    ELSIF rec.op = 'delete' THEN
      PERFORM private.rules_release_delete_row(rec.table_name, rec.row_key);
      IF private.rules_release_retired_table(rec.table_name) THEN
        INSERT INTO public.codex_retired_ids (entity_type, id, retired_by)
        VALUES (rec.table_name, rec.row_key, p_actor::text)
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END LOOP;

  -- after_row for every change
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = p_version
  LOOP
    v_after := private.rules_release_live_row(rec.table_name, rec.row_key);
    UPDATE private.rules_release_changes
      SET after_row = v_after
      WHERE release_version = p_version
        AND table_name = rec.table_name
        AND row_key = rec.row_key;
  END LOOP;
END;
$$;

CREATE FUNCTION private.rules_release_apply_withdraw(p_version text, p_actor uuid) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  rec private.rules_release_changes;
  v_arch text;
  v_final jsonb;
BEGIN
  -- Restore deleted archetype parents first so levels can be reinserted.
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = p_version
      AND table_name = 'codex_archetypes'
      AND op = 'delete'
    ORDER BY row_key
  LOOP
    PERFORM private.rules_release_insert_row(rec.table_name, rec.before_row);
    IF private.rules_release_retired_table(rec.table_name) THEN
      DELETE FROM public.codex_retired_ids
      WHERE entity_type = rec.table_name AND id = rec.row_key;
    END IF;
  END LOOP;

  -- Restore levels for deleted archetypes and touched existing archetypes.
  FOR v_arch IN
    SELECT DISTINCT split_part(c.row_key, ':', 1)
    FROM private.rules_release_changes c
    WHERE c.release_version = p_version
      AND c.table_name = 'codex_archetype_levels'
    UNION
    SELECT c.row_key
    FROM private.rules_release_changes c
    WHERE c.release_version = p_version
      AND c.table_name = 'codex_archetypes'
    ORDER BY 1
  LOOP
    IF EXISTS (
      SELECT 1 FROM private.rules_release_changes c
      WHERE c.release_version = p_version
        AND c.table_name = 'codex_archetypes'
        AND c.op = 'insert'
        AND c.row_key = v_arch
    ) THEN
      CONTINUE;
    END IF;

    IF EXISTS (
      SELECT 1 FROM private.rules_release_changes c
      WHERE c.release_version = p_version
        AND c.table_name = 'codex_archetypes'
        AND c.op = 'delete'
        AND c.row_key = v_arch
    ) THEN
      SELECT coalesce(jsonb_agg(c.before_row ORDER BY c.row_key), '[]'::jsonb)
        INTO v_final
      FROM private.rules_release_changes c
      WHERE c.release_version = p_version
        AND c.table_name = 'codex_archetype_levels'
        AND split_part(c.row_key, ':', 1) = v_arch
        AND c.before_row IS NOT NULL;
      PERFORM private.rules_release_rewrite_levels(v_arch, v_final);
      CONTINUE;
    END IF;

    SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.level), '[]'::jsonb)
      INTO v_final
    FROM public.codex_archetype_levels l
    WHERE l.archetype_id = v_arch;

    -- current live levels minus those added or modified in the release
    SELECT coalesce(jsonb_agg(elem ORDER BY (elem ->> 'level')::int), '[]'::jsonb)
      INTO v_final
    FROM jsonb_array_elements(coalesce(v_final, '[]'::jsonb)) elem
    WHERE NOT EXISTS (
      SELECT 1 FROM private.rules_release_changes c
      WHERE c.release_version = p_version
        AND c.table_name = 'codex_archetype_levels'
        AND c.op IN ('insert', 'update')
        AND c.row_key = (elem ->> 'archetype_id') || ':' || (elem ->> 'level')
    );

    -- plus before_row of modified or removed levels
    SELECT coalesce(v_final, '[]'::jsonb) || coalesce(jsonb_agg(c.before_row ORDER BY c.row_key), '[]'::jsonb)
      INTO v_final
    FROM private.rules_release_changes c
    WHERE c.release_version = p_version
      AND c.table_name = 'codex_archetype_levels'
      AND c.op IN ('update', 'delete')
      AND split_part(c.row_key, ':', 1) = v_arch
      AND c.before_row IS NOT NULL;

    PERFORM private.rules_release_rewrite_levels(v_arch, v_final);
  END LOOP;

  -- Drop newly added archetypes (levels cascade).
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = p_version
      AND table_name = 'codex_archetypes'
      AND op = 'insert'
    ORDER BY row_key
  LOOP
    PERFORM private.rules_release_delete_row(rec.table_name, rec.row_key);
    IF private.rules_release_retired_table(rec.table_name) THEN
      INSERT INTO public.codex_retired_ids (entity_type, id, retired_by)
      VALUES (rec.table_name, rec.row_key, p_actor::text)
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  -- Restore updated archetype parents (content columns only).
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = p_version
      AND table_name = 'codex_archetypes'
      AND op = 'update'
    ORDER BY row_key
  LOOP
    PERFORM private.rules_release_update_row(rec.table_name, rec.before_row);
  END LOOP;

  -- Other tables
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = p_version
      AND table_name NOT IN ('codex_archetypes', 'codex_archetype_levels')
    ORDER BY table_name, row_key
  LOOP
    IF rec.op = 'update' THEN
      PERFORM private.rules_release_update_row(rec.table_name, rec.before_row);
    ELSIF rec.op = 'delete' THEN
      PERFORM private.rules_release_insert_row(rec.table_name, rec.before_row);
      IF private.rules_release_retired_table(rec.table_name) THEN
        DELETE FROM public.codex_retired_ids
        WHERE entity_type = rec.table_name AND id = rec.row_key;
      END IF;
    ELSIF rec.op = 'insert' THEN
      PERFORM private.rules_release_delete_row(rec.table_name, rec.row_key);
      IF private.rules_release_retired_table(rec.table_name) THEN
        INSERT INTO public.codex_retired_ids (entity_type, id, retired_by)
        VALUES (rec.table_name, rec.row_key, p_actor::text)
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- D. Fold lockdown into the existing rules_releases guard
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_rules_release_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  ready boolean := public.accept_or_defer_ready();
  v_owner text;
  v_role text;
BEGIN
  IF private.rules_guard_bypassed() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO v_owner
  FROM pg_catalog.pg_class c
  WHERE c.oid = 'public.rules_releases'::regclass;

  -- Trigger is SECURITY DEFINER, so current_user is always the owner.
  -- The invoking role is current_setting('role') ('none' for the table owner).
  v_role := current_setting('role');

  IF NOT private.rules_in_release()
     AND v_role IS DISTINCT FROM 'none'
     AND v_role IS DISTINCT FROM v_owner THEN
    RAISE EXCEPTION 'RULES_RELEASE_LOCKED: direct write refused'
      USING ERRCODE = 'PGR02';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'released' THEN
      RAISE EXCEPTION 'RULES_PUBLISH_GUARD: rules_releases DELETE blocked'
        USING ERRCODE = 'PGR01';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.accept_or_defer_enabled IS TRUE AND ready IS NOT TRUE THEN
    RAISE EXCEPTION 'RULES_PUBLISH_GUARD: rules_releases accept_or_defer_enabled blocked'
      USING ERRCODE = 'PGR01';
  END IF;

  IF NEW.status = 'released'
     AND NEW.numeric_diff_count > 0
     AND ready IS NOT TRUE
     AND NEW.accept_or_defer_enabled IS NOT TRUE THEN
    RAISE EXCEPTION 'RULES_PUBLISH_GUARD: rules_releases numeric release blocked'
      USING ERRCODE = 'PGR01';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'released' THEN
    IF NEW.status = 'withdrawn'
       AND NEW.version IS NOT DISTINCT FROM OLD.version
       AND NEW.parent_version IS NOT DISTINCT FROM OLD.parent_version
       AND NEW.accept_or_defer_enabled IS NOT DISTINCT FROM OLD.accept_or_defer_enabled
       AND NEW.numeric_diff_count IS NOT DISTINCT FROM OLD.numeric_diff_count
       AND NEW.rules_checksum IS NOT DISTINCT FROM OLD.rules_checksum
       AND NEW.notes IS NOT DISTINCT FROM OLD.notes
       AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
       AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
       AND NEW.released_at IS NOT DISTINCT FROM OLD.released_at THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'RULES_PUBLISH_GUARD: rules_releases UPDATE blocked'
      USING ERRCODE = 'PGR01';
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- C. Public RPCs
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.rules_release_create(p_actor uuid, p_notes text DEFAULT NULL) RETURNS text
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_next integer;
  v_version text;
BEGIN
  PERFORM private.rules_release_require_admin(p_actor);

  IF EXISTS (
    SELECT 1 FROM public.rules_releases
    WHERE status = 'draft' AND discarded_at IS NULL
  ) THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: an open draft already exists'
      USING ERRCODE = 'PGR02';
  END IF;

  SELECT coalesce(max(substring(version FROM 6)::integer), 0) + 1
    INTO v_next
  FROM public.rules_releases
  WHERE version ~ '^soc-v[0-9]+$';

  v_version := 'soc-v' || v_next::text;

  PERFORM private.rules_release_mark();

  INSERT INTO public.rules_releases (
    version, status, parent_version, notes, created_by, review_state
  ) VALUES (
    v_version, 'draft', public.active_rules_version(), p_notes, p_actor, 'preparing'
  );

  INSERT INTO private.rules_release_events (release_version, event, actor, detail)
  VALUES (v_version, 'created', p_actor, jsonb_build_object('notes', p_notes));

  RETURN v_version;
END;
$$;

CREATE FUNCTION public.rules_release_save_change(
  p_actor uuid,
  p_version text,
  p_table text,
  p_row_key text,
  p_op text,
  p_proposed jsonb,
  p_expected_revision integer
) RETURNS integer
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_table text;
  v_draft public.rules_releases;
  v_change private.rules_release_changes;
  v_live jsonb;
  v_revision integer;
  v_op text := p_op;
  v_base jsonb;
  v_proposed jsonb := p_proposed;
BEGIN
  PERFORM private.rules_release_require_admin(p_actor);
  v_table := private.rules_release_table(p_table);
  v_draft := private.rules_release_lock_draft(p_version);

  IF v_op NOT IN ('insert', 'update', 'delete') THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: invalid op'
      USING ERRCODE = 'PGR02';
  END IF;

  SELECT * INTO v_change
  FROM private.rules_release_changes
  WHERE release_version = p_version
    AND table_name = v_table
    AND row_key = p_row_key
  FOR UPDATE;

  IF FOUND THEN
    IF p_expected_revision IS NULL OR v_change.revision IS DISTINCT FROM p_expected_revision THEN
      RAISE EXCEPTION 'RULES_RELEASE_STATE: draft row changed'
        USING ERRCODE = 'PGR02';
    END IF;
  ELSE
    IF p_expected_revision IS NOT NULL THEN
      RAISE EXCEPTION 'RULES_RELEASE_STATE: draft row changed'
        USING ERRCODE = 'PGR02';
    END IF;
  END IF;

  v_live := private.rules_release_live_row(v_table, p_row_key);

  IF v_op IN ('insert', 'update') THEN
    PERFORM private.rules_release_validate_proposed(v_table, p_row_key, p_proposed);
  END IF;

  IF v_op = 'insert' THEN
    IF v_live IS NOT NULL THEN
      RAISE EXCEPTION 'RULES_RELEASE_STATE: insert key already exists'
        USING ERRCODE = 'PGR02';
    END IF;
    IF private.rules_release_retired_table(v_table) AND EXISTS (
      SELECT 1 FROM public.codex_retired_ids
      WHERE entity_type = v_table AND id = p_row_key
    ) THEN
      RAISE EXCEPTION 'RULES_RELEASE_STATE: insert key is retired'
        USING ERRCODE = 'PGR02';
    END IF;
    v_base := NULL;
  ELSIF v_op IN ('update', 'delete') THEN
    IF v_change.op = 'insert' THEN
      IF v_op = 'delete' THEN
        PERFORM private.rules_release_reset_if_reviewed(p_version);
        DELETE FROM private.rules_release_changes
        WHERE release_version = p_version
          AND table_name = v_table
          AND row_key = p_row_key;
        INSERT INTO private.rules_release_events (release_version, event, actor, detail)
        VALUES (
          p_version, 'change_dropped', p_actor,
          jsonb_build_object('table_name', v_table, 'row_key', p_row_key, 'op', 'insert', 'revision', v_change.revision)
        );
        RETURN v_change.revision;
      END IF;
      -- updating a draft insert keeps it an insert
      v_op := 'insert';
      v_base := NULL;
    ELSE
      IF v_live IS NULL THEN
        RAISE EXCEPTION 'RULES_RELEASE_STATE: live row missing'
          USING ERRCODE = 'PGR02';
      END IF;
      v_base := coalesce(v_change.base_row, v_live);
      IF v_op = 'delete' THEN
        v_proposed := NULL;
      END IF;
    END IF;
  END IF;

  PERFORM private.rules_release_reset_if_reviewed(p_version);

  IF v_change.release_version IS NOT NULL THEN
    v_revision := v_change.revision + 1;
    UPDATE private.rules_release_changes
      SET op = v_op,
          base_row = v_base,
          proposed_row = v_proposed,
          revision = v_revision,
          prepared_by = p_actor,
          prepared_at = now()
      WHERE release_version = p_version
        AND table_name = v_table
        AND row_key = p_row_key;
  ELSE
    v_revision := 1;
    INSERT INTO private.rules_release_changes (
      release_version, table_name, row_key, op, base_row, proposed_row,
      revision, prepared_by, prepared_at
    ) VALUES (
      p_version, v_table, p_row_key, v_op, v_base, v_proposed,
      1, p_actor, now()
    );
  END IF;

  INSERT INTO private.rules_release_events (release_version, event, actor, detail)
  VALUES (
    p_version, 'prepared', p_actor,
    jsonb_build_object('table_name', v_table, 'row_key', p_row_key, 'op', v_op, 'revision', v_revision)
  );

  RETURN v_revision;
END;
$$;

CREATE FUNCTION public.rules_release_drop_change(
  p_actor uuid,
  p_version text,
  p_table text,
  p_row_key text,
  p_expected_revision integer
) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_table text;
  v_change private.rules_release_changes;
BEGIN
  PERFORM private.rules_release_require_admin(p_actor);
  v_table := private.rules_release_table(p_table);
  PERFORM private.rules_release_lock_draft(p_version);

  SELECT * INTO v_change
  FROM private.rules_release_changes
  WHERE release_version = p_version
    AND table_name = v_table
    AND row_key = p_row_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: draft row changed'
      USING ERRCODE = 'PGR02';
  END IF;

  IF p_expected_revision IS NULL OR v_change.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: draft row changed'
      USING ERRCODE = 'PGR02';
  END IF;

  PERFORM private.rules_release_reset_if_reviewed(p_version);

  DELETE FROM private.rules_release_changes
  WHERE release_version = p_version
    AND table_name = v_table
    AND row_key = p_row_key;

  INSERT INTO private.rules_release_events (release_version, event, actor, detail)
  VALUES (
    p_version, 'change_dropped', p_actor,
    jsonb_build_object(
      'table_name', v_table,
      'row_key', p_row_key,
      'op', v_change.op,
      'revision', v_change.revision
    )
  );
END;
$$;

CREATE FUNCTION public.rules_release_transition(
  p_actor uuid,
  p_version text,
  p_action text,
  p_note text DEFAULT NULL
) RETURNS text
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_draft public.rules_releases;
  v_event text;
  v_dropped jsonb;
  v_count integer;
BEGIN
  PERFORM private.rules_release_require_admin(p_actor);
  v_draft := private.rules_release_lock_draft(p_version);

  IF p_action NOT IN ('submit', 'approve', 'reject', 'return', 'discard') THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: invalid action'
      USING ERRCODE = 'PGR02';
  END IF;

  PERFORM private.rules_release_mark();

  IF p_action = 'submit' THEN
    IF v_draft.review_state IS DISTINCT FROM 'preparing' THEN
      RAISE EXCEPTION 'RULES_RELEASE_STATE: submit requires preparing'
        USING ERRCODE = 'PGR02';
    END IF;
    UPDATE public.rules_releases
      SET review_state = 'submitted',
          submitted_by = p_actor,
          submitted_at = now()
      WHERE version = p_version;
    v_event := 'submitted';
  ELSIF p_action = 'approve' THEN
    IF v_draft.review_state IS DISTINCT FROM 'submitted' THEN
      RAISE EXCEPTION 'RULES_RELEASE_STATE: approve requires submitted'
        USING ERRCODE = 'PGR02';
    END IF;
    UPDATE public.rules_releases
      SET review_state = 'approved',
          approved_by = p_actor,
          approved_at = now()
      WHERE version = p_version;
    v_event := 'approved';
  ELSIF p_action = 'reject' THEN
    IF v_draft.review_state IS DISTINCT FROM 'submitted' THEN
      RAISE EXCEPTION 'RULES_RELEASE_STATE: reject requires submitted'
        USING ERRCODE = 'PGR02';
    END IF;
    UPDATE public.rules_releases
      SET review_state = 'rejected'
      WHERE version = p_version;
    v_event := 'rejected';
  ELSIF p_action = 'return' THEN
    IF v_draft.review_state NOT IN ('submitted', 'approved', 'rejected') THEN
      RAISE EXCEPTION 'RULES_RELEASE_STATE: return requires submitted, approved, or rejected'
        USING ERRCODE = 'PGR02';
    END IF;
    UPDATE public.rules_releases
      SET review_state = 'preparing',
          approved_by = NULL,
          approved_at = NULL
      WHERE version = p_version;
    v_event := 'returned';
  ELSE
    IF v_draft.review_state IS DISTINCT FROM 'preparing' THEN
      RAISE EXCEPTION 'RULES_RELEASE_STATE: discard requires preparing'
        USING ERRCODE = 'PGR02';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'table_name', table_name,
             'row_key', row_key,
             'op', op,
             'revision', revision
           ) ORDER BY table_name, row_key), '[]'::jsonb),
           count(*)::int
      INTO v_dropped, v_count
    FROM private.rules_release_changes
    WHERE release_version = p_version;

    DELETE FROM private.rules_release_changes WHERE release_version = p_version;

    UPDATE public.rules_releases
      SET discarded_at = now()
      WHERE version = p_version;

    INSERT INTO private.rules_release_events (release_version, event, actor, detail)
    VALUES (
      p_version, 'discarded', p_actor,
      jsonb_build_object('note', p_note, 'dropped', v_dropped, 'count', v_count)
    );
    RETURN 'discarded';
  END IF;

  INSERT INTO private.rules_release_events (release_version, event, actor, detail)
  VALUES (p_version, v_event, p_actor, jsonb_build_object('note', p_note));

  RETURN p_action;
END;
$$;

CREATE FUNCTION public.rules_release_publish(p_actor uuid, p_version text) RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_draft public.rules_releases;
  rec private.rules_release_changes;
  v_live jsonb;
  v_count integer;
  v_checksum text;
BEGIN
  PERFORM private.rules_release_require_admin(p_actor);

  SELECT * INTO v_draft
  FROM public.rules_releases
  WHERE version = p_version
  FOR UPDATE;

  IF NOT FOUND
     OR v_draft.status IS DISTINCT FROM 'draft'
     OR v_draft.discarded_at IS NOT NULL
     OR v_draft.review_state IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: publish requires an approved draft'
      USING ERRCODE = 'PGR02';
  END IF;

  IF v_draft.parent_version IS DISTINCT FROM public.active_rules_version() THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: stale parent version'
      USING ERRCODE = 'PGR02';
  END IF;

  FOR rec IN
    SELECT * FROM private.rules_release_changes WHERE release_version = p_version
  LOOP
    v_live := private.rules_release_live_row(rec.table_name, rec.row_key);
    IF rec.op = 'insert' THEN
      IF v_live IS NOT NULL THEN
        RAISE EXCEPTION 'RULES_RELEASE_STATE: stale base'
          USING ERRCODE = 'PGR02';
      END IF;
    ELSE
      IF v_live IS NULL
         OR private.rules_row_content(rec.table_name, rec.base_row)
            IS DISTINCT FROM private.rules_row_content(rec.table_name, v_live) THEN
        RAISE EXCEPTION 'RULES_RELEASE_STATE: stale base'
          USING ERRCODE = 'PGR02';
      END IF;
    END IF;
  END LOOP;

  v_count := private.rules_release_numeric_diff(p_version);

  -- Mark the release first so the M4 numeric guard still sees this UPDATE.
  -- Live-table bypass is set only after that check passes.
  PERFORM private.rules_release_mark();

  UPDATE public.rules_releases
    SET status = 'released',
        released_at = now(),
        released_by = p_actor,
        numeric_diff_count = v_count
    WHERE version = p_version;

  PERFORM private.rules_release_mark_apply_live();

  PERFORM private.rules_release_apply_publish(p_version, p_actor);

  SELECT md5(coalesce(string_agg(
           table_name || '|' || row_key || '|' || coalesce(private.rules_row_content(table_name, after_row)::text, ''),
           ',' ORDER BY table_name, row_key
         ), ''))
    INTO v_checksum
  FROM private.rules_release_changes
  WHERE release_version = p_version;

  UPDATE public.rules_releases
    SET rules_checksum = v_checksum
    WHERE version = p_version;

  INSERT INTO private.rules_release_events (release_version, event, actor, detail)
  VALUES (
    p_version, 'released', p_actor,
    jsonb_build_object('numeric_diff_count', v_count, 'rules_checksum', v_checksum)
  );

  RETURN jsonb_build_object(
    'version', p_version,
    'numeric_diff_count', v_count,
    'rules_checksum', v_checksum
  );
END;
$$;

CREATE FUNCTION public.rules_release_withdraw(p_actor uuid, p_version text) RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_row public.rules_releases;
BEGIN
  PERFORM private.rules_release_require_admin(p_actor);

  SELECT * INTO v_row
  FROM public.rules_releases
  WHERE version = p_version
  FOR UPDATE;

  IF NOT FOUND
     OR v_row.status IS DISTINCT FROM 'released'
     OR p_version IS DISTINCT FROM public.active_rules_version() THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: withdraw requires the latest released version'
      USING ERRCODE = 'PGR02';
  END IF;

  PERFORM private.rules_release_mark_apply_live();
  PERFORM private.rules_release_apply_withdraw(p_version, p_actor);

  UPDATE public.rules_releases
    SET status = 'withdrawn',
        withdrawn_by = p_actor,
        withdrawn_at = now()
    WHERE version = p_version;

  INSERT INTO private.rules_release_events (release_version, event, actor, detail)
  VALUES (p_version, 'withdrawn', p_actor, '{}'::jsonb);

  RETURN jsonb_build_object('version', p_version, 'status', 'withdrawn');
END;
$$;

CREATE FUNCTION public.rules_release_admin_rows(p_actor uuid, p_table text) RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_table text;
  v_draft text;
  v_rows jsonb := '[]'::jsonb;
  v_live jsonb;
  rec private.rules_release_changes;
  v_merged jsonb;
BEGIN
  PERFORM private.rules_release_require_admin(p_actor);
  v_table := private.rules_release_table(p_table);

  SELECT version INTO v_draft
  FROM public.rules_releases
  WHERE status = 'draft' AND discarded_at IS NULL;

  CASE v_table
    WHEN 'core_rules' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.core_rules t;
    WHEN 'codex_archetypes' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_archetypes t;
    WHEN 'codex_archetype_levels' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.archetype_id, t.level), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_archetype_levels t;
    WHEN 'codex_creature_feats' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_creature_feats t;
    WHEN 'codex_equipment' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_equipment t;
    WHEN 'codex_feats' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_feats t;
    WHEN 'codex_parts' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_parts t;
    WHEN 'codex_properties' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_properties t;
    WHEN 'codex_skills' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_skills t;
    WHEN 'codex_species' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_species t;
    WHEN 'codex_traits' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.codex_traits t;
    WHEN 'official_powers' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.official_powers t;
    WHEN 'official_techniques' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.official_techniques t;
    WHEN 'official_empowered_techniques' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.official_empowered_techniques t;
    WHEN 'official_items' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.official_items t;
    WHEN 'official_enhanced_items' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.official_enhanced_items t;
    WHEN 'official_creatures' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb)
        INTO v_rows
      FROM public.official_creatures t;
    ELSE
      RAISE EXCEPTION 'RULES_RELEASE_STATE: unknown table %', p_table
        USING ERRCODE = 'PGR02';
  END CASE;

  IF v_draft IS NULL THEN
    RETURN jsonb_build_object('draft_version', NULL, 'rows', v_rows);
  END IF;

  -- overlay draft changes
  FOR rec IN
    SELECT * FROM private.rules_release_changes
    WHERE release_version = v_draft
      AND table_name = v_table
    ORDER BY row_key
  LOOP
    IF rec.op = 'delete' THEN
      SELECT coalesce(jsonb_agg(elem), '[]'::jsonb)
        INTO v_rows
      FROM jsonb_array_elements(v_rows) elem
      WHERE (
        CASE WHEN v_table = 'codex_archetype_levels'
          THEN (elem ->> 'archetype_id') || ':' || (elem ->> 'level')
          ELSE elem ->> 'id'
        END
      ) IS DISTINCT FROM rec.row_key;
    ELSIF rec.op = 'insert' THEN
      v_rows := v_rows || jsonb_build_array(
        rec.proposed_row || jsonb_build_object('_draft', jsonb_build_object('op', rec.op, 'revision', rec.revision))
      );
    ELSE
      SELECT elem INTO v_live
      FROM jsonb_array_elements(v_rows) elem
      WHERE (
        CASE WHEN v_table = 'codex_archetype_levels'
          THEN (elem ->> 'archetype_id') || ':' || (elem ->> 'level')
          ELSE elem ->> 'id'
        END
      ) = rec.row_key
      LIMIT 1;

      v_merged := rec.proposed_row;
      IF v_live IS NOT NULL THEN
        IF v_live ? 'image_id' THEN
          v_merged := jsonb_set(v_merged, '{image_id}', coalesce(v_live -> 'image_id', 'null'::jsonb), true);
        END IF;
        IF v_live ? 'image_url' THEN
          v_merged := jsonb_set(v_merged, '{image_url}', coalesce(v_live -> 'image_url', 'null'::jsonb), true);
        END IF;
        IF v_live ? 'catalog_listing' THEN
          v_merged := jsonb_set(v_merged, '{catalog_listing}', coalesce(v_live -> 'catalog_listing', 'null'::jsonb), true);
        END IF;
        IF v_live ? 'source' THEN
          v_merged := jsonb_set(v_merged, '{source}', coalesce(v_live -> 'source', 'null'::jsonb), true);
        END IF;
        IF v_live ? 'sources' THEN
          v_merged := jsonb_set(v_merged, '{sources}', coalesce(v_live -> 'sources', 'null'::jsonb), true);
        END IF;
      END IF;
      v_merged := v_merged || jsonb_build_object('_draft', jsonb_build_object('op', rec.op, 'revision', rec.revision));

      SELECT coalesce(jsonb_agg(
               CASE
                 WHEN (
                   CASE WHEN v_table = 'codex_archetype_levels'
                     THEN (elem ->> 'archetype_id') || ':' || (elem ->> 'level')
                     ELSE elem ->> 'id'
                   END
                 ) = rec.row_key THEN v_merged
                 ELSE elem
               END
             ), '[]'::jsonb)
        INTO v_rows
      FROM jsonb_array_elements(v_rows) elem;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('draft_version', v_draft, 'rows', v_rows);
END;
$$;

CREATE FUNCTION public.rules_release_workspace(p_actor uuid, p_version text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_active text;
  v_open text;
  v_selected text;
  v_releases jsonb;
  v_changes jsonb;
  v_events jsonb;
BEGIN
  PERFORM private.rules_release_require_admin(p_actor);

  v_active := public.active_rules_version();

  SELECT version INTO v_open
  FROM public.rules_releases
  WHERE status = 'draft' AND discarded_at IS NULL;

  v_selected := coalesce(p_version, v_open, v_active);

  SELECT coalesce(jsonb_agg(row_to_json(r)::jsonb ORDER BY r.created_at DESC, r.version DESC), '[]'::jsonb)
    INTO v_releases
  FROM (
    SELECT rel.*,
           (SELECT count(*)::int FROM private.rules_release_changes c WHERE c.release_version = rel.version) AS change_count
    FROM public.rules_releases rel
  ) r;

  SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.table_name, c.row_key), '[]'::jsonb)
    INTO v_changes
  FROM private.rules_release_changes c
  WHERE c.release_version = v_selected;

  SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id), '[]'::jsonb)
    INTO v_events
  FROM private.rules_release_events e
  WHERE e.release_version = v_selected;

  RETURN jsonb_build_object(
    'active_version', v_active,
    'open_draft_version', v_open,
    'releases', v_releases,
    'selected_version', v_selected,
    'changes', v_changes,
    'events', v_events
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION private.rules_in_release() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_row_content(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_require_admin(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_mark() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_mark_apply_live() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_table(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_retired_table(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_column_names(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_live_row(text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_proposed_key(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_validate_proposed(text, text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_lock_draft(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_reset_if_reviewed(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_numeric_diff(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_col_list(text[]) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_insert_cols(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_content_cols(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_null_missing_image(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_insert_row(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_update_row(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_delete_row(text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_rewrite_levels(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_capture_cascade_levels(text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_apply_publish(text, uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_apply_withdraw(text, uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_release_events_append_only() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.rules_release_create(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rules_release_save_change(uuid, text, text, text, text, jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rules_release_drop_change(uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rules_release_transition(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rules_release_publish(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rules_release_withdraw(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rules_release_admin_rows(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rules_release_workspace(uuid, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.rules_release_create(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rules_release_save_change(uuid, text, text, text, text, jsonb, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.rules_release_drop_change(uuid, text, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.rules_release_transition(uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rules_release_publish(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rules_release_withdraw(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rules_release_admin_rows(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rules_release_workspace(uuid, text) TO service_role;
