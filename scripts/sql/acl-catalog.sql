-- Read-only catalog snapshot for scripts/check-catalog-parity.mjs.
-- Same shape as the Dec 15 export, plus md5(pg_get_functiondef(oid)) on each
-- public and private function. The parity script keeps the in-scope projection
-- and hashes policy expressions before comparing them. This statement does not write.

SET default_transaction_read_only = on;
SET row_security = off;

SELECT json_build_object(
  'schemas', COALESCE((SELECT json_agg(x ORDER BY x.nspname) FROM (
    SELECT n.nspname, pg_get_userbyid(n.nspowner) AS owner, n.nspacl::text AS acl
    FROM pg_namespace n
    WHERE n.nspname IN ('public', 'private', 'storage')
  ) x), '[]'::json),
  'schema_acl_exploded', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname, pg_get_userbyid(a.grantor) AS grantor,
      CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
      a.privilege_type, a.is_grantable
    FROM pg_namespace n, aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner))) a
    WHERE n.nspname IN ('public', 'private', 'storage')
    ORDER BY 1, 3, 4
  ) x), '[]'::json),
  'default_acl', COALESCE((SELECT json_agg(x) FROM (
    SELECT pg_get_userbyid(d.defaclrole) AS role, COALESCE(n.nspname, '<all schemas>') AS schema,
      d.defaclobjtype AS objtype, d.defaclacl::text AS acl
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
    ORDER BY 1, 2, 3
  ) x), '[]'::json),
  'default_acl_exploded', COALESCE((SELECT json_agg(x) FROM (
    SELECT pg_get_userbyid(d.defaclrole) AS role, COALESCE(n.nspname, '<all schemas>') AS schema,
      d.defaclobjtype AS objtype, pg_get_userbyid(a.grantor) AS grantor,
      CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
      a.privilege_type, a.is_grantable
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace,
      aclexplode(d.defaclacl) a
    ORDER BY 1, 2, 3, 5, 6
  ) x), '[]'::json),
  'relations', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, c.relname AS name, c.relkind AS kind, pg_get_userbyid(c.relowner) AS owner,
      c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced, c.relacl::text AS acl,
      c.reloptions,
      CASE WHEN c.relkind IN ('v', 'm') THEN pg_get_viewdef(c.oid, true) END AS view_definition
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
    ORDER BY 1, 3, 2
  ) x), '[]'::json),
  'relation_acl_exploded', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, c.relname AS name, c.relkind AS kind, (c.relacl IS NULL) AS acl_is_default,
      pg_get_userbyid(a.grantor) AS grantor,
      CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
      a.privilege_type, a.is_grantable
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace,
      aclexplode(COALESCE(c.relacl, acldefault(CASE WHEN c.relkind = 'S' THEN 'S'::"char" ELSE 'r'::"char" END, c.relowner))) a
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
    ORDER BY 1, 2, 6, 7
  ) x), '[]'::json),
  'role_table_grants', COALESCE((SELECT json_agg(x) FROM (
    SELECT table_schema, table_name, grantor, grantee, privilege_type, is_grantable
    FROM information_schema.role_table_grants
    WHERE table_schema IN ('public', 'private', 'storage')
      AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC', 'postgres')
    ORDER BY 1, 2, 4, 5
  ) x), '[]'::json),
  'column_acl_exploded', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, c.relname AS table_name, at.attname AS column_name,
      pg_get_userbyid(a.grantor) AS grantor,
      CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
      a.privilege_type, a.is_grantable
    FROM pg_attribute at
    JOIN pg_class c ON c.oid = at.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace,
      aclexplode(at.attacl) a
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND at.attacl IS NOT NULL
    ORDER BY 1, 2, 3, 5, 6
  ) x), '[]'::json),
  'information_schema_column_privileges', COALESCE((SELECT json_agg(x) FROM (
    SELECT table_schema, table_name, column_name, grantor, grantee, privilege_type, is_grantable
    FROM information_schema.column_privileges
    WHERE table_schema IN ('public', 'private', 'storage')
      AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC', 'postgres')
    ORDER BY 1, 2, 3, 5, 6
  ) x), '[]'::json),
  'routines', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, p.proname AS name, pg_get_function_identity_arguments(p.oid) AS identity_args,
      p.prokind AS kind, pg_get_userbyid(p.proowner) AS owner, p.prosecdef AS security_definer,
      p.proconfig, p.proacl::text AS acl, (p.proacl IS NULL) AS acl_is_default, l.lanname AS language,
      p.provolatile AS volatility, pg_get_function_result(p.oid) AS returns, e.extname AS extension,
      md5(pg_get_functiondef(p.oid)) AS body_hash
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    LEFT JOIN pg_depend d ON d.objid = p.oid AND d.classid = 'pg_proc'::regclass AND d.deptype = 'e'
    LEFT JOIN pg_extension e ON e.oid = d.refobjid
    WHERE n.nspname IN ('public', 'private')
    ORDER BY 1, 2, 3
  ) x), '[]'::json),
  'routine_acl_exploded', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, p.proname AS name, pg_get_function_identity_arguments(p.oid) AS identity_args,
      pg_get_userbyid(a.grantor) AS grantor,
      CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
      a.privilege_type, a.is_grantable
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace,
      aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE n.nspname IN ('public', 'private')
    ORDER BY 1, 2, 3, 5, 6
  ) x), '[]'::json),
  'information_schema_routine_privileges', COALESCE((SELECT json_agg(x) FROM (
    SELECT routine_schema, routine_name, specific_name, grantor, grantee, privilege_type, is_grantable
    FROM information_schema.routine_privileges
    WHERE routine_schema IN ('public', 'private')
      AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC', 'postgres')
    ORDER BY 1, 2, 3, 5, 6
  ) x), '[]'::json),
  'rls_flags', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, c.relname AS name, c.relkind AS kind,
      c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND c.relkind IN ('r', 'p')
    ORDER BY 1, 2
  ) x), '[]'::json),
  'policies', COALESCE((SELECT json_agg(x) FROM (
    SELECT schemaname, tablename, policyname, permissive, roles::text AS roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname IN ('public', 'private', 'storage')
    ORDER BY 1, 2, 3
  ) x), '[]'::json),
  'triggers', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, c.relname AS table_name, t.tgname AS trigger_name, t.tgenabled AS enabled,
      t.tgisinternal AS internal, t.tgfoid::regprocedure::text AS function, pg_get_triggerdef(t.oid, true) AS definition
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND NOT t.tgisinternal
    ORDER BY 1, 2, 3
  ) x), '[]'::json),
  'internal_trigger_count_excluded', (
    SELECT count(*) FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND t.tgisinternal
  ),
  'event_triggers', COALESCE((SELECT json_agg(x ORDER BY x.evtname) FROM (
    SELECT e.evtname, e.evtevent, e.evtenabled, pg_get_userbyid(e.evtowner) AS owner,
      e.evtfoid::regprocedure::text AS function, e.evttags
    FROM pg_event_trigger e
  ) x), '[]'::json),
  'buckets', COALESCE((SELECT json_agg(x ORDER BY x.id) FROM (
    SELECT id, name, "public", file_size_limit, allowed_mime_types, created_at, updated_at
    FROM storage.buckets
  ) x), '[]'::json),
  'sequences', COALESCE((SELECT json_agg(x) FROM (
    SELECT schemaname AS schema, sequencename AS name, sequenceowner AS owner, data_type,
      start_value::text AS start_value, min_value::text AS min_value, max_value::text AS max_value,
      increment_by::text AS increment_by, cycle, cache_size::text AS cache_size
    FROM pg_sequences
    WHERE schemaname IN ('public', 'private', 'storage')
    ORDER BY 1, 2
  ) x), '[]'::json),
  'sequence_ownership', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, s.relname AS sequence, tn.nspname AS owned_by_schema, tc.relname AS owned_by_table,
      a.attname AS owned_by_column, d.deptype
    FROM pg_class s
    JOIN pg_namespace n ON n.oid = s.relnamespace
    LEFT JOIN pg_depend d ON d.objid = s.oid AND d.classid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
    LEFT JOIN pg_class tc ON tc.oid = d.refobjid
    LEFT JOIN pg_namespace tn ON tn.oid = tc.relnamespace
    LEFT JOIN pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
    WHERE s.relkind = 'S' AND n.nspname IN ('public', 'private', 'storage')
    ORDER BY 1, 2
  ) x), '[]'::json),
  'sequence_backed_columns', COALESCE((SELECT json_agg(x) FROM (
    SELECT table_schema, table_name, column_name, is_identity, identity_generation
    FROM information_schema.columns
    WHERE table_schema IN ('public', 'private', 'storage')
      AND (is_identity = 'YES' OR column_default LIKE 'nextval%')
    ORDER BY 1, 2, 3
  ) x), '[]'::json),
  'sequence_acl_exploded', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, c.relname AS name, c.relkind AS kind, (c.relacl IS NULL) AS acl_is_default,
      pg_get_userbyid(a.grantor) AS grantor,
      CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
      a.privilege_type, a.is_grantable
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace,
      aclexplode(COALESCE(c.relacl, acldefault('S'::"char", c.relowner))) a
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND c.relkind = 'S'
    ORDER BY 1, 2, 6, 7
  ) x), '[]'::json),
  'views', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, c.relname AS name, c.relkind AS kind, pg_get_viewdef(c.oid, true) AS view_definition
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND c.relkind IN ('v', 'm')
    ORDER BY 1, 2
  ) x), '[]'::json),
  'extensions', COALESCE((SELECT json_agg(x ORDER BY x.extname) FROM (
    SELECT e.extname, e.extversion, n.nspname AS schema
    FROM pg_extension e
    JOIN pg_namespace n ON n.oid = e.extnamespace
  ) x), '[]'::json),
  'types', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, t.typname AS name, t.typtype AS type_kind, pg_get_userbyid(t.typowner) AS owner,
      t.typcategory AS category, (SELECT c.relkind FROM pg_class c WHERE c.oid = t.typrelid) AS relkind
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND t.typtype IN ('e', 'd', 'c', 'r', 'm')
      AND NOT (t.typtype = 'c' AND EXISTS (
        SELECT 1 FROM pg_class c WHERE c.oid = t.typrelid AND c.relkind NOT IN ('c')
      ))
    ORDER BY 1, 2
  ) x), '[]'::json),
  'enum_labels', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, t.typname AS enum_name, e.enumlabel AS label, e.enumsortorder AS sort_order
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname IN ('public', 'private', 'storage')
    ORDER BY 1, 2, 4
  ) x), '[]'::json),
  'domains', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, t.typname AS name, format_type(t.typbasetype, t.typtypmod) AS base_type,
      t.typnotnull AS not_null, t.typdefault AS default_expr
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname IN ('public', 'private', 'storage')
      AND t.typtype = 'd'
    ORDER BY 1, 2
  ) x), '[]'::json),
  'indexes', COALESCE((SELECT json_agg(x) FROM (
    SELECT schemaname AS schema, tablename AS table_name, indexname AS index_name, indexdef AS definition
    FROM pg_indexes
    WHERE schemaname IN ('public', 'private', 'storage')
    ORDER BY 1, 2, 3
  ) x), '[]'::json),
  'constraints', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, COALESCE(c.relname, tn.typname) AS on_object, con.conname AS constraint_name,
      con.contype AS type, pg_get_constraintdef(con.oid, true) AS definition, con.convalidated AS validated,
      con.condeferrable AS deferrable
    FROM pg_constraint con
    JOIN pg_namespace n ON n.oid = con.connamespace
    LEFT JOIN pg_class c ON c.oid = con.conrelid
    LEFT JOIN pg_type tn ON tn.oid = con.contypid
    WHERE n.nspname IN ('public', 'private', 'storage')
    ORDER BY 1, 2, 3
  ) x), '[]'::json),
  'columns', COALESCE((SELECT json_agg(x) FROM (
    SELECT n.nspname AS schema, c.relname AS table_name, a.attnum AS ordinal, a.attname AS column_name,
      format_type(a.atttypid, a.atttypmod) AS data_type, a.attnotnull AS not_null,
      pg_get_expr(ad.adbin, ad.adrelid) AS default_expr, a.attidentity AS identity, a.attgenerated AS generated,
      a.attacl::text AS column_acl
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
    WHERE n.nspname IN ('public', 'private')
      AND c.relkind IN ('r', 'p', 'v', 'm')
      AND a.attnum > 0
      AND NOT a.attisdropped
    ORDER BY 1, 2, 3
  ) x), '[]'::json),
  'publication_defs', COALESCE((SELECT json_agg(x ORDER BY x.pubname) FROM (
    SELECT pubname, pg_get_userbyid(pubowner) AS owner, puballtables, pubinsert, pubupdate, pubdelete, pubtruncate
    FROM pg_publication
  ) x), '[]'::json),
  'publication_tables', COALESCE((SELECT json_agg(x ORDER BY x.pubname, x.schemaname, x.tablename) FROM (
    SELECT pubname, schemaname, tablename, attnames::text AS attnames, rowfilter
    FROM pg_publication_tables
  ) x), '[]'::json)
) AS catalog;
