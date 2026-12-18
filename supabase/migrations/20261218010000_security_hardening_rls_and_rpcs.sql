-- DB security hardening: SECURITY DEFINER RPCs and codex_retired_ids RLS.
-- Additive; preserves existing RPC signatures, quota checks, and library-kind mapping.

ALTER TABLE public.codex_retired_ids ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.codex_retired_ids FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.codex_retired_ids TO service_role;
DROP POLICY IF EXISTS "Deny client access to codex_retired_ids" ON public.codex_retired_ids;
CREATE POLICY "Deny client access to codex_retired_ids"
  ON public.codex_retired_ids
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);
COMMENT ON TABLE public.codex_retired_ids IS
  'Tombstones for deleted codex/official entity ids. Service-role access only; explicit deny-all RLS policy for anon/authenticated.';

CREATE OR REPLACE FUNCTION public.insert_table_row_from_jsonb_keys(p_target regclass, p_row jsonb) RETURNS void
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

  IF p_target NOT IN (
    'public.user_powers'::regclass,
    'public.user_techniques'::regclass,
    'public.user_empowered_techniques'::regclass,
    'public.user_items'::regclass,
    'public.user_creatures'::regclass,
    'public.user_species'::regclass
  ) THEN
    RAISE EXCEPTION 'Disallowed target table %', p_target USING ERRCODE = '42501';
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

CREATE OR REPLACE FUNCTION public.insert_user_library_row_with_quota(p_library_kind text, p_row jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'auth'
    AS $$
DECLARE
  v_owner_id text := auth.uid()::text;
  v_row_user_id text := nullif(p_row->>'user_id', '');
  v_row_camel_user_id text := nullif(p_row->>'userId', '');
  v_id text := coalesce(nullif(p_row->>'id',''), nullif(p_row->>'docId',''));
  v_safe_row jsonb;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF v_row_user_id IS NOT NULL AND v_row_user_id <> v_owner_id THEN
    RAISE EXCEPTION 'Row user_id must match caller' USING ERRCODE = '42501';
  END IF;
  IF v_row_camel_user_id IS NOT NULL AND v_row_camel_user_id <> v_owner_id THEN
    RAISE EXCEPTION 'Row user_id must match caller' USING ERRCODE = '42501';
  END IF;
  IF v_row_user_id IS NOT NULL AND v_row_camel_user_id IS NOT NULL AND v_row_user_id <> v_row_camel_user_id THEN
    RAISE EXCEPTION 'Row user_id must match caller' USING ERRCODE = '42501';
  END IF;
  IF v_row_user_id IS NULL AND v_row_camel_user_id IS NULL THEN
    RAISE EXCEPTION 'Row user_id must match caller' USING ERRCODE = '42501';
  END IF;
  IF nullif(v_id,'') IS NULL THEN
    RAISE EXCEPTION 'Row id is required' USING ERRCODE = '22023';
  END IF;

  v_safe_row := p_row || jsonb_build_object('user_id', v_owner_id);

  PERFORM public.lock_user_profile_for_writes(v_owner_id);

  CASE p_library_kind
    WHEN 'powers' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_powers');
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_powers'::regclass, v_safe_row);
    WHEN 'techniques' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_techniques');
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_techniques'::regclass, v_safe_row);
    WHEN 'empowered-techniques' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_techniques');
      PERFORM public.insert_table_row_from_jsonb_keys(
        'public.user_empowered_techniques'::regclass, v_safe_row
      );
    WHEN 'items' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_armaments');
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_items'::regclass, v_safe_row);
    WHEN 'creatures' THEN
      PERFORM public.assert_account_create_quota(v_owner_id, 'custom_creatures');
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_creatures'::regclass, v_safe_row);
    WHEN 'species' THEN
      PERFORM public.insert_table_row_from_jsonb_keys('public.user_species'::regclass, v_safe_row);
    ELSE
      RAISE EXCEPTION 'Unknown library kind %', p_library_kind USING ERRCODE = '22023';
  END CASE;

  RETURN jsonb_build_object('id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.insert_table_row_from_jsonb_keys(regclass, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.insert_user_library_row_with_quota(text, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.insert_user_library_row_with_quota(text, jsonb) TO authenticated;
