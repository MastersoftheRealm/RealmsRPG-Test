-- M4: publish guard blocking numeric rule changes until accept-or-defer ships
-- (ClickUp 1dfe8wf68ej). Live tables are the publish surface until RM-09.
--
-- Accepted gaps (documented):
--   * Brand-new INSERT rows may carry any numbers. DELETE of an existing row is
--     blocked, so delete-then-reinsert of the same id cannot land.
--   * Number words ("half", "twice", "double") are not tokens.
--   * A typo fix that changes a digit is blocked.
--
-- Owner / migration bypass (same transaction; keep the row through COMMIT):
--   INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current());
--   -- numeric data change, including archetype levels and rules_releases --
--   COMMIT;
-- Do not DELETE the bypass row before COMMIT: the deferred
-- codex_archetype_levels check runs at commit and must still see the row.
-- Leftover rows are harmless because later transactions have a different txid.
-- Optional cleanup after COMMIT:
--   DELETE FROM private.rules_guard_bypass WHERE txid <> txid_current();
--
-- Restore (postgres is not superuser; pg_restore --disable-triggers fails):
--   ALTER TABLE ... DISABLE TRIGGER USER; restore; ENABLE TRIGGER USER;
--   then re-run sql/tests/m4_publish_guard_pgtap.sql.

-- ---------------------------------------------------------------------------
-- F. Owner / migration bypass table
-- ---------------------------------------------------------------------------
CREATE TABLE private.rules_guard_bypass (
  txid bigint PRIMARY KEY
);

COMMENT ON TABLE private.rules_guard_bypass IS
  'Per-transaction owner bypass for the rules publish guard. Keep the row through COMMIT so deferred archetype-level checks still see it. txid matching makes leftovers harmless.';

ALTER TABLE private.rules_guard_bypass ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.rules_guard_bypass FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- A. Shared helpers
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.accept_or_defer_ready() RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY INVOKER
    SET search_path = ''
    AS $$
  SELECT false;
$$;

COMMENT ON FUNCTION public.accept_or_defer_ready() IS
  'M4 publish-guard switch. Returns false until M8 accept-or-defer ships.';

CREATE FUNCTION public.rules_number_tokens(p_text text) RETURNS text[]
    LANGUAGE plpgsql
    IMMUTABLE
    SET search_path = ''
    AS $$
DECLARE
  src text;
  tokens text[] := ARRAY[]::text[];
  n integer;
  i integer;
  ch text;
  prev text;
  look text;
  start_i integer;
  raw text;
  normalized text;
  minus boolean;
  saw_digit boolean;
  saw_dot boolean;
  saw_slash boolean;
  saw_d boolean;
BEGIN
  IF p_text IS NULL OR p_text = '' THEN
    RETURN ARRAY[]::text[];
  END IF;

  src := p_text;
  src := replace(src, '½', ' 1/2 ');
  src := replace(src, '⅓', ' 1/3 ');
  src := replace(src, '⅔', ' 2/3 ');
  src := replace(src, '¼', ' 1/4 ');
  src := replace(src, '¾', ' 3/4 ');
  src := replace(src, '⅕', ' 1/5 ');
  src := replace(src, '⅖', ' 2/5 ');
  src := replace(src, '⅗', ' 3/5 ');
  src := replace(src, '⅘', ' 4/5 ');
  src := replace(src, '⅙', ' 1/6 ');
  src := replace(src, '⅚', ' 5/6 ');
  src := replace(src, '⅛', ' 1/8 ');
  src := replace(src, '⅜', ' 3/8 ');
  src := replace(src, '⅝', ' 5/8 ');
  src := replace(src, '⅞', ' 7/8 ');
  src := replace(src, '⅐', ' 1/7 ');
  src := replace(src, '⅑', ' 1/9 ');
  src := replace(src, '⅒', ' 1/10 ');

  n := char_length(src);
  i := 1;
  WHILE i <= n LOOP
    ch := substr(src, i, 1);
    look := substr(src, i, 2);

    minus := false;
    start_i := i;

    IF ch IN ('-', '−', '–') THEN
      prev := CASE WHEN i = 1 THEN '' ELSE substr(src, i - 1, 1) END;
      -- Unary minus only at start or after whitespace / '('.
      -- An en dash between digits (30–60 cm) is a range separator.
      IF (i = 1 OR prev ~ '[[:space:]]' OR prev = '(')
         AND (
           substr(src, i + 1, 1) ~ '[0-9]'
           OR (
             lower(substr(src, i + 1, 1)) = 'd'
             AND substr(src, i + 2, 1) ~ '[0-9]'
           )
         ) THEN
        minus := true;
        i := i + 1;
        ch := substr(src, i, 1);
      ELSE
        i := i + 1;
        CONTINUE;
      END IF;
    END IF;

    -- Bare dice: d20 / D20
    IF lower(ch) = 'd' AND substr(src, i + 1, 1) ~ '[0-9]' THEN
      raw := 'd';
      i := i + 1;
      WHILE i <= n AND substr(src, i, 1) ~ '[0-9]' LOOP
        raw := raw || substr(src, i, 1);
        i := i + 1;
      END LOOP;
      tokens := tokens || CASE WHEN minus THEN '-' || lower(raw) ELSE lower(raw) END;
      CONTINUE;
    END IF;

    IF ch !~ '[0-9]' THEN
      i := i + 1;
      CONTINUE;
    END IF;

    raw := '';
    saw_digit := false;
    saw_dot := false;
    saw_slash := false;
    saw_d := false;
    WHILE i <= n LOOP
      ch := substr(src, i, 1);
      IF ch ~ '[0-9]' THEN
        raw := raw || ch;
        saw_digit := true;
        i := i + 1;
      ELSIF NOT saw_d AND NOT saw_slash AND NOT saw_dot AND lower(ch) = 'd'
            AND substr(src, i + 1, 1) ~ '[0-9]' THEN
        raw := raw || 'd';
        saw_d := true;
        i := i + 1;
      ELSIF NOT saw_d AND NOT saw_slash AND NOT saw_dot AND ch = '.'
            AND substr(src, i + 1, 1) ~ '[0-9]' THEN
        raw := raw || '.';
        saw_dot := true;
        i := i + 1;
      ELSIF NOT saw_d AND NOT saw_slash AND NOT saw_dot AND ch = '/'
            AND substr(src, i + 1, 1) ~ '[0-9]' THEN
        raw := raw || '/';
        saw_slash := true;
        i := i + 1;
      ELSE
        EXIT;
      END IF;
    END LOOP;

    IF NOT saw_digit THEN
      CONTINUE;
    END IF;

    raw := lower(raw);
    IF saw_d THEN
      normalized := raw;
    ELSIF saw_slash THEN
      normalized := raw;
    ELSIF saw_dot THEN
      normalized := trim(trailing '0' FROM (raw::numeric)::text);
      IF right(normalized, 1) = '.' THEN
        normalized := left(normalized, char_length(normalized) - 1);
      END IF;
    ELSE
      normalized := raw;
    END IF;

    IF minus THEN
      normalized := '-' || normalized;
    END IF;
    tokens := tokens || normalized;
  END LOOP;

  RETURN tokens;
END;
$$;

COMMENT ON FUNCTION public.rules_number_tokens(text) IS
  'Ordered normalized number tokens in rules text. 1.0 = 1; dice lowercased; unary minus only at start or after whitespace/(. En dash between digits is a range separator. Number words are not tokens.';

CREATE FUNCTION public.rules_mechanical_projection(p_table text, p_row jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    IMMUTABLE
    SET search_path = ''
    AS $$
DECLARE
  excluded text[] := ARRAY[
    'name', 'source', 'sources', 'image_id', 'image_url', 'catalog_listing',
    'created_at', 'updated_at', 'createdAt', 'updatedAt', 'syncMeta'
  ];
  id_columns text[];
  result jsonb := '{}'::jsonb;
  key text;
  val jsonb;
  projected jsonb;
BEGIN
  IF p_row IS NULL THEN
    RETURN NULL;
  END IF;

  IF p_table = 'codex_archetype_levels' THEN
    RETURN jsonb_build_object(
      'level', p_row -> 'level',
      'feats', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'feats')) -> 'v',
      'skills', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'skills')) -> 'v',
      'powers', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'powers')) -> 'v',
      'techniques', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'techniques')) -> 'v',
      'armaments', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'armaments')) -> 'v',
      'equipment', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'equipment')) -> 'v',
      'remove_feats', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'remove_feats')) -> 'v',
      'remove_powers', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'remove_powers')) -> 'v',
      'remove_techniques', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'remove_techniques')) -> 'v',
      'remove_armaments', public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', p_row -> 'remove_armaments')) -> 'v',
      'notes', to_jsonb(public.rules_number_tokens(p_row ->> 'notes'))
    );
  END IF;

  -- Internal: normalize one ID-set value stored under key "v".
  IF p_table = '__id_set__' THEN
    val := p_row -> 'v';
    IF val IS NULL OR val = 'null'::jsonb THEN
      RETURN jsonb_build_object('v', '[]'::jsonb);
    END IF;
    IF jsonb_typeof(val) = 'array' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s), '[]'::jsonb)
        INTO projected
      FROM (
        SELECT DISTINCT btrim(elem #>> '{}') AS s
        FROM jsonb_array_elements(val) AS t(elem)
        WHERE btrim(coalesce(elem #>> '{}', '')) <> ''
      ) q;
      RETURN jsonb_build_object('v', projected);
    END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s), '[]'::jsonb)
      INTO projected
    FROM (
      SELECT DISTINCT btrim(part) AS s
      FROM unnest(string_to_array(coalesce(val #>> '{}', ''), ',')) AS part
      WHERE btrim(part) <> ''
    ) q;
    RETURN jsonb_build_object('v', projected);
  END IF;

  -- Internal: recursive JSONB projection. p_row is the value; p_table carries the key hint in caller.
  IF p_table = '__jsonb__' THEN
    IF jsonb_typeof(p_row) = 'object' THEN
      FOR key, val IN SELECT * FROM jsonb_each(p_row) LOOP
        IF key = ANY (excluded) THEN
          CONTINUE;
        END IF;
        IF key IN (
          'id', 'feats', 'skills', 'powers', 'techniques', 'armaments', 'equipment',
          'weapons', 'armor', 'shields', 'variants', 'innatePowers', 'innate_powers',
          'remove_feats', 'remove_powers', 'remove_techniques', 'remove_armaments',
          'skill_req', 'base_feat_id', 'option_trait_ids', 'species_traits',
          'ancestry_traits', 'flaws', 'characteristics'
        ) AND jsonb_typeof(val) IN ('string', 'array', 'number') THEN
          IF jsonb_typeof(val) = 'array' AND EXISTS (
            SELECT 1 FROM jsonb_array_elements(val) e WHERE jsonb_typeof(e) = 'object'
          ) THEN
            SELECT coalesce(jsonb_agg(public.rules_mechanical_projection('__jsonb__', e) ORDER BY ordinality), '[]'::jsonb)
              INTO projected
            FROM jsonb_array_elements(val) WITH ORDINALITY AS t(e, ordinality);
            result := result || jsonb_build_object(key, projected);
          ELSE
            result := result || jsonb_build_object(
              key,
              public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', val)) -> 'v'
            );
          END IF;
        ELSIF jsonb_typeof(val) IN ('object', 'array') THEN
          result := result || jsonb_build_object(key, public.rules_mechanical_projection('__jsonb__', val));
        ELSIF jsonb_typeof(val) = 'number' OR jsonb_typeof(val) = 'boolean' THEN
          result := result || jsonb_build_object(key, val);
        ELSIF jsonb_typeof(val) = 'string' THEN
          result := result || jsonb_build_object(key, to_jsonb(public.rules_number_tokens(val #>> '{}')));
        ELSIF val = 'null'::jsonb THEN
          result := result || jsonb_build_object(key, val);
        END IF;
      END LOOP;
      RETURN result;
    ELSIF jsonb_typeof(p_row) = 'array' THEN
      SELECT coalesce(jsonb_agg(public.rules_mechanical_projection('__jsonb__', e) ORDER BY ordinality), '[]'::jsonb)
        INTO projected
      FROM jsonb_array_elements(p_row) WITH ORDINALITY AS t(e, ordinality);
      RETURN projected;
    ELSIF jsonb_typeof(p_row) = 'number' OR jsonb_typeof(p_row) = 'boolean' THEN
      RETURN p_row;
    ELSIF jsonb_typeof(p_row) = 'string' THEN
      RETURN to_jsonb(public.rules_number_tokens(p_row #>> '{}'));
    END IF;
    RETURN p_row;
  END IF;

  id_columns := CASE p_table
    WHEN 'codex_feats' THEN ARRAY['skill_req', 'base_feat_id']
    WHEN 'codex_creature_feats' THEN ARRAY['base_feat_id']
    WHEN 'codex_traits' THEN ARRAY['option_trait_ids']
    WHEN 'codex_species' THEN ARRAY['skills', 'species_traits', 'ancestry_traits', 'flaws', 'characteristics']
    WHEN 'codex_archetypes' THEN ARRAY[
      'level1_feats', 'level1_skills', 'level1_powers', 'level1_techniques',
      'level1_armaments', 'level1_equipment', 'level1_innate_powers',
      'level1_remove_feats', 'level1_remove_powers', 'level1_remove_techniques',
      'level1_remove_armaments'
    ]
    WHEN 'codex_skills' THEN ARRAY['base_skill']
    WHEN 'official_enhanced_items' THEN ARRAY[
      'base_item_id', 'power_id', 'base_item_source', 'power_source'
    ]
    ELSE ARRAY[]::text[]
  END;

  -- Critic: guard id PK changes (codex IDs are numeric). id is included.
  FOR key, val IN SELECT * FROM jsonb_each(p_row) LOOP
    IF key = ANY (excluded) THEN
      CONTINUE;
    END IF;
    IF key = ANY (id_columns) THEN
      result := result || jsonb_build_object(
        key,
        public.rules_mechanical_projection('__id_set__', jsonb_build_object('v', val)) -> 'v'
      );
    ELSIF jsonb_typeof(val) IN ('object', 'array') THEN
      result := result || jsonb_build_object(key, public.rules_mechanical_projection('__jsonb__', val));
    ELSIF jsonb_typeof(val) = 'number' OR jsonb_typeof(val) = 'boolean' THEN
      result := result || jsonb_build_object(key, val);
    ELSIF jsonb_typeof(val) = 'string' THEN
      IF key = 'id' THEN
        result := result || jsonb_build_object(key, val);
      ELSE
        result := result || jsonb_build_object(key, to_jsonb(public.rules_number_tokens(val #>> '{}')));
      END IF;
    ELSIF val IS NULL OR val = 'null'::jsonb THEN
      result := result || jsonb_build_object(key, 'null'::jsonb);
    END IF;
  END LOOP;

  RETURN result;
END;
$$;

COMMENT ON FUNCTION public.rules_mechanical_projection(text, jsonb) IS
  'Mechanical projection of a guarded row. Includes id. Excludes name/source/sources/image/catalog/timestamps. ID lists and exact-match reference columns (codex_feats.skill_req/base_feat_id, codex_skills.base_skill, official_enhanced_items.base_item_id/power_id/base_item_source/power_source, and the other listed ID-set columns) are sorted sets. Text uses rules_number_tokens.';

CREATE FUNCTION private.rules_guard_bypassed() RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM private.rules_guard_bypass
    WHERE txid = txid_current()
  );
$$;

REVOKE ALL ON FUNCTION public.accept_or_defer_ready() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rules_number_tokens(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rules_mechanical_projection(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.rules_guard_bypassed() FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- B. Normal tables (16): BEFORE UPDATE OR DELETE + BEFORE TRUNCATE
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.enforce_rules_publish_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
  IF private.rules_guard_bypassed() OR public.accept_or_defer_ready() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'RULES_PUBLISH_GUARD: % TRUNCATE blocked', TG_TABLE_NAME
      USING ERRCODE = 'PGR01';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'RULES_PUBLISH_GUARD: % DELETE blocked', TG_TABLE_NAME
      USING ERRCODE = 'PGR01';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF public.rules_mechanical_projection(TG_TABLE_NAME, to_jsonb(OLD))
       IS DISTINCT FROM public.rules_mechanical_projection(TG_TABLE_NAME, to_jsonb(NEW)) THEN
      RAISE EXCEPTION 'RULES_PUBLISH_GUARD: % UPDATE blocked', TG_TABLE_NAME
        USING ERRCODE = 'PGR01';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_rules_publish_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER rules_publish_guard_core_rules
  BEFORE UPDATE OR DELETE ON public.core_rules
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_codex_archetypes
  BEFORE UPDATE OR DELETE ON public.codex_archetypes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_codex_creature_feats
  BEFORE UPDATE OR DELETE ON public.codex_creature_feats
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_codex_equipment
  BEFORE UPDATE OR DELETE ON public.codex_equipment
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_codex_feats
  BEFORE UPDATE OR DELETE ON public.codex_feats
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_codex_parts
  BEFORE UPDATE OR DELETE ON public.codex_parts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_codex_properties
  BEFORE UPDATE OR DELETE ON public.codex_properties
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_codex_skills
  BEFORE UPDATE OR DELETE ON public.codex_skills
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_codex_species
  BEFORE UPDATE OR DELETE ON public.codex_species
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_codex_traits
  BEFORE UPDATE OR DELETE ON public.codex_traits
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_official_powers
  BEFORE UPDATE OR DELETE ON public.official_powers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_official_techniques
  BEFORE UPDATE OR DELETE ON public.official_techniques
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_official_empowered_techniques
  BEFORE UPDATE OR DELETE ON public.official_empowered_techniques
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_official_items
  BEFORE UPDATE OR DELETE ON public.official_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_official_enhanced_items
  BEFORE UPDATE OR DELETE ON public.official_enhanced_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_official_creatures
  BEFORE UPDATE OR DELETE ON public.official_creatures
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_publish_guard();

CREATE TRIGGER rules_publish_guard_truncate_core_rules
  BEFORE TRUNCATE ON public.core_rules
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_archetypes
  BEFORE TRUNCATE ON public.codex_archetypes
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_creature_feats
  BEFORE TRUNCATE ON public.codex_creature_feats
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_equipment
  BEFORE TRUNCATE ON public.codex_equipment
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_feats
  BEFORE TRUNCATE ON public.codex_feats
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_parts
  BEFORE TRUNCATE ON public.codex_parts
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_properties
  BEFORE TRUNCATE ON public.codex_properties
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_skills
  BEFORE TRUNCATE ON public.codex_skills
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_species
  BEFORE TRUNCATE ON public.codex_species
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_traits
  BEFORE TRUNCATE ON public.codex_traits
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_codex_archetype_levels
  BEFORE TRUNCATE ON public.codex_archetype_levels
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_official_powers
  BEFORE TRUNCATE ON public.official_powers
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_official_techniques
  BEFORE TRUNCATE ON public.official_techniques
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_official_empowered_techniques
  BEFORE TRUNCATE ON public.official_empowered_techniques
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_official_items
  BEFORE TRUNCATE ON public.official_items
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_official_enhanced_items
  BEFORE TRUNCATE ON public.official_enhanced_items
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();
CREATE TRIGGER rules_publish_guard_truncate_official_creatures
  BEFORE TRUNCATE ON public.official_creatures
  FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_rules_publish_guard();

-- ---------------------------------------------------------------------------
-- C. codex_archetype_levels deferred net diff
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.track_archetype_level_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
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

CREATE FUNCTION public.check_archetype_level_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  rec record;
  current_projection jsonb;
BEGIN
  IF private.rules_guard_bypassed() OR public.accept_or_defer_ready() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF to_regclass('pg_temp.rules_guard_levels_before') IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  FOR rec IN
    SELECT archetype_id, level, projection
    FROM pg_temp.rules_guard_levels_before
  LOOP
    SELECT public.rules_mechanical_projection('codex_archetype_levels', to_jsonb(l))
      INTO current_projection
    FROM public.codex_archetype_levels l
    WHERE l.archetype_id = rec.archetype_id
      AND l.level = rec.level;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'RULES_PUBLISH_GUARD: codex_archetype_levels % blocked', TG_OP
        USING ERRCODE = 'PGR01';
    END IF;

    IF current_projection IS DISTINCT FROM rec.projection THEN
      RAISE EXCEPTION 'RULES_PUBLISH_GUARD: codex_archetype_levels % blocked', TG_OP
        USING ERRCODE = 'PGR01';
    END IF;
  END LOOP;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.track_archetype_level_guard() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.check_archetype_level_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER track_archetype_level_guard
  AFTER INSERT OR UPDATE OR DELETE ON public.codex_archetype_levels
  FOR EACH ROW EXECUTE FUNCTION public.track_archetype_level_guard();

CREATE CONSTRAINT TRIGGER check_archetype_level_guard
  AFTER INSERT OR UPDATE OR DELETE ON public.codex_archetype_levels
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.check_archetype_level_guard();

-- ---------------------------------------------------------------------------
-- E. rules_releases
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.enforce_rules_release_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  ready boolean := public.accept_or_defer_ready();
BEGIN
  IF private.rules_guard_bypassed() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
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

REVOKE ALL ON FUNCTION public.enforce_rules_release_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER rules_publish_guard_rules_releases
  BEFORE INSERT OR UPDATE OR DELETE ON public.rules_releases
  FOR EACH ROW EXECUTE FUNCTION public.enforce_rules_release_guard();
