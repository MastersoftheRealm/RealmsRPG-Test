-- M4 RM-09 PR 2: single-writer lock on live rule tables.
-- ClickUp 1dfe8wf68en. Content INSERT/UPDATE/DELETE is refused unless a
-- release RPC or the owner bypass is active. Direct-edit metadata columns
-- stay writable so image sync, listing toggle, Admin > Sources, and
-- rename_codex_source keep working.
--
-- Also drops three unused PR 1 helpers and refuses withdrawing baseline soc-v1.

-- ---------------------------------------------------------------------------
-- A. Single-writer lock on the existing publish-guard trigger function
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_rules_publish_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
BEGIN
  IF private.rules_guard_bypassed() OR private.rules_in_release() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'RULES_PUBLISH_GUARD: % TRUNCATE blocked', TG_TABLE_NAME
      USING ERRCODE = 'PGR01';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD)
      - 'image_id' - 'image_url' - 'catalog_listing' - 'source' - 'sources' - 'updated_at';
    v_new := to_jsonb(NEW)
      - 'image_id' - 'image_url' - 'catalog_listing' - 'source' - 'sources' - 'updated_at';
    IF v_old IS NOT DISTINCT FROM v_new THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'RULES_RELEASE_REQUIRED: % % blocked', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'PGR01';
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_rules_publish_guard() FROM PUBLIC, anon, authenticated, service_role;

-- Recreate the 16 row triggers so INSERT is covered. Names stay the same.
DROP TRIGGER IF EXISTS rules_publish_guard_core_rules ON public.core_rules;
CREATE TRIGGER rules_publish_guard_core_rules
  BEFORE INSERT OR UPDATE OR DELETE ON public.core_rules
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_codex_archetypes ON public.codex_archetypes;
CREATE TRIGGER rules_publish_guard_codex_archetypes
  BEFORE INSERT OR UPDATE OR DELETE ON public.codex_archetypes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_codex_creature_feats ON public.codex_creature_feats;
CREATE TRIGGER rules_publish_guard_codex_creature_feats
  BEFORE INSERT OR UPDATE OR DELETE ON public.codex_creature_feats
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_codex_equipment ON public.codex_equipment;
CREATE TRIGGER rules_publish_guard_codex_equipment
  BEFORE INSERT OR UPDATE OR DELETE ON public.codex_equipment
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_codex_feats ON public.codex_feats;
CREATE TRIGGER rules_publish_guard_codex_feats
  BEFORE INSERT OR UPDATE OR DELETE ON public.codex_feats
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_codex_parts ON public.codex_parts;
CREATE TRIGGER rules_publish_guard_codex_parts
  BEFORE INSERT OR UPDATE OR DELETE ON public.codex_parts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_codex_properties ON public.codex_properties;
CREATE TRIGGER rules_publish_guard_codex_properties
  BEFORE INSERT OR UPDATE OR DELETE ON public.codex_properties
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_codex_skills ON public.codex_skills;
CREATE TRIGGER rules_publish_guard_codex_skills
  BEFORE INSERT OR UPDATE OR DELETE ON public.codex_skills
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_codex_species ON public.codex_species;
CREATE TRIGGER rules_publish_guard_codex_species
  BEFORE INSERT OR UPDATE OR DELETE ON public.codex_species
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_codex_traits ON public.codex_traits;
CREATE TRIGGER rules_publish_guard_codex_traits
  BEFORE INSERT OR UPDATE OR DELETE ON public.codex_traits
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_official_powers ON public.official_powers;
CREATE TRIGGER rules_publish_guard_official_powers
  BEFORE INSERT OR UPDATE OR DELETE ON public.official_powers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_official_techniques ON public.official_techniques;
CREATE TRIGGER rules_publish_guard_official_techniques
  BEFORE INSERT OR UPDATE OR DELETE ON public.official_techniques
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_official_empowered_techniques ON public.official_empowered_techniques;
CREATE TRIGGER rules_publish_guard_official_empowered_techniques
  BEFORE INSERT OR UPDATE OR DELETE ON public.official_empowered_techniques
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_official_items ON public.official_items;
CREATE TRIGGER rules_publish_guard_official_items
  BEFORE INSERT OR UPDATE OR DELETE ON public.official_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_official_enhanced_items ON public.official_enhanced_items;
CREATE TRIGGER rules_publish_guard_official_enhanced_items
  BEFORE INSERT OR UPDATE OR DELETE ON public.official_enhanced_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

DROP TRIGGER IF EXISTS rules_publish_guard_official_creatures ON public.official_creatures;
CREATE TRIGGER rules_publish_guard_official_creatures
  BEFORE INSERT OR UPDATE OR DELETE ON public.official_creatures
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

-- ---------------------------------------------------------------------------
-- B. Archetype levels: refuse content writes unless a release or bypass is active
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.track_archetype_level_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
  IF NOT (private.rules_guard_bypassed() OR private.rules_in_release()) THEN
    RAISE EXCEPTION 'RULES_RELEASE_REQUIRED: codex_archetype_levels % blocked', TG_OP
      USING ERRCODE = 'PGR01';
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS rules_guard_levels_before (
    archetype_id text NOT NULL,
    level integer NOT NULL,
    projection jsonb NOT NULL,
    PRIMARY KEY (archetype_id, level)
  ) ON COMMIT DROP;

  IF TG_OP = 'DELETE' OR TG_OP = 'UPDATE' THEN
    INSERT INTO pg_temp.rules_guard_levels_before (archetype_id, level, projection)
    VALUES (
      OLD.archetype_id,
      OLD.level,
      public.rules_mechanical_projection('codex_archetype_levels', to_jsonb(OLD))
    )
    ON CONFLICT (archetype_id, level) DO NOTHING;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_archetype_level_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
  IF private.rules_guard_bypassed() OR private.rules_in_release() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'RULES_RELEASE_REQUIRED: codex_archetype_levels % blocked', TG_OP
    USING ERRCODE = 'PGR01';
END;
$$;

REVOKE ALL ON FUNCTION public.track_archetype_level_guard() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.check_archetype_level_guard() FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- C. Critic cleanup: drop unused PR 1 helpers
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS private.rules_release_col_list(text[]);
DROP FUNCTION IF EXISTS private.rules_release_insert_cols(text);
DROP FUNCTION IF EXISTS private.rules_release_content_cols(text);

-- ---------------------------------------------------------------------------
-- D. Critic cleanup: refuse withdrawing baseline soc-v1
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rules_release_withdraw(p_actor uuid, p_version text) RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_row public.rules_releases;
BEGIN
  PERFORM private.rules_release_require_admin(p_actor);

  IF p_version = 'soc-v1' THEN
    RAISE EXCEPTION 'RULES_RELEASE_STATE: cannot withdraw baseline soc-v1'
      USING ERRCODE = 'PGR02';
  END IF;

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

REVOKE ALL ON FUNCTION public.rules_release_withdraw(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rules_release_withdraw(uuid, text) TO service_role;
