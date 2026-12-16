# Prod catalog export, RealmsRPG-Test (lbqhiwudvifmkjtkccdg), 2026-12-15

Read-only catalog export for the Master Plan v3 task 1A (migrations baseline) planner, covering the G2 "full catalog set" and the G4 facts from Critic's review (ClickUp comment 1600280000051726).

- Method: Supabase connector `execute_sql`, SELECT-only queries against pg_catalog / information_schema views. No writes, no DDL, no user-table data rows.
- Schemas: public, private, storage (policies on storage.objects, storage.buckets). pg_default_acl, extensions, event triggers and publications are database-wide.
- Taken: Dec 15, 2026, about 6:51 PM ET. Server: PostgreSQL 17.6.
- Four batched queries (A–D) each returned one `json_build_object`; the per-area files below were split out of those results. The full query text is at the bottom.
- 12_sequences.json: sequence limits are stored as strings; the first pass rounded max_value through a JSON number, so it was re-read with ::text.
- No emails, keys or connection strings are included. `created_by` from the migration history was dropped because it holds an email address.

## Files

| File | Rows | Source query / key |
|---|---|---|
| 01_schemas_and_schema_acl.json | schemas: 3; schema_acl_exploded: 20 | A: schemas, schema_acl_exploded |
| 02_default_acl.json | default_acl: 24; default_acl_exploded: 300 | A: default_acl, default_acl_exploded |
| 03_relations.json | relations: 68 | B: relations |
| 04_relation_acl_exploded.json | relation_acl_exploded: 1632 | B: relation_acl_exploded |
| 05_role_table_grants.json | role_table_grants: 1356 | B: role_table_grants |
| 06_column_privileges.json | column_acl_exploded: 6; information_schema_column_privileges: 10070 | B: column_acl_exploded, column_privileges |
| 07_routines.json | routines: 49 | C: routines |
| 08_routine_privileges.json | routine_acl_exploded: 124; information_schema_routine_privileges: 124 | C: routine_acl_exploded, routine_privileges |
| 09_rls_flags.json | rls_flags: 67 | B: relations (schema, name, kind, rls_enabled, rls_forced for relkind r/p) |
| 10_policies.json | policies: 132 | C: policies |
| 11_storage_buckets.json | buckets: 4 | A: buckets |
| 12_sequences.json | sequences: 1; sequence_ownership: 1; sequence_backed_columns: 1; sequence_acl_exploded: 12 | D + B: sequences, sequence_ownership, identity_columns; sequence_acl_exploded = relation_acl_exploded rows with kind S |
| 13_views.json | views: 0 | B: relations rows with kind v/m |
| 14_triggers_and_event_triggers.json | triggers: 53; internal_trigger_count_excluded: 302; event_triggers: 7 | C + A: triggers, internal_trigger_count; event_triggers |
| 15_extensions.json | extensions: 5 | A: extensions |
| 16_types_and_enums.json | types: 3; enum_labels: 15; domains: 0 | D: types, enums, domains |
| 17_indexes.json | indexes: 193 | D: indexes |
| 18_constraints.json | constraints: 201 | D: constraints |
| 19_columns.json | columns: 744 | D: columns |
| 20_publications.json | publication_defs: 2; publication_tables: 6 | A: publication_defs, publications |
| 21_migration_history.json | migrations: 15 | A: migrations (version, name kept; created_by dropped) |

## Cross-checks against Critic's review
- public tables: 57 (matches)
- public functions 43, private functions 6 (matches)
- public policies 124, storage.objects policies 8 (matches)
- public non-internal triggers 42 (matches); storage has 11 more
- migration history rows: 15 (matches)
- buckets: 4 (matches)
- RLS: 57/57 public tables enabled, 0 forced (matches); all 67 tables incl. storage are enabled, 0 forced
- supabase_realtime has 5 public tables (matches)
- PUBLIC EXECUTE (=X) on 13 public functions (matches G1)
- explicit column ACLs: 6, all on public.user_profiles for authenticated (matches G1's "4 column grants on user_profiles", counted as 4 columns)
- private schema ACL grants USAGE to authenticated (matches G1)
- pg_default_acl in public for postgres and supabase_admin: tables arwdDxtm, functions X, sequences rwU to anon, authenticated, service_role (matches G1)
- event trigger ensure_rls -> rls_auto_enable(); trigger trg_prevent_unauthorized_role_change present
- No views or materialized views in public, private or storage. private schema has no relations (only 6 functions).

## Queries

### Query A

```sql
select json_build_object(
 'schemas', (select json_agg(x order by x.nspname) from (select n.nspname, pg_get_userbyid(n.nspowner) owner, n.nspacl::text acl from pg_namespace n where n.nspname in ('public','private','storage')) x),
 'schema_acl_exploded', (select json_agg(x) from (select n.nspname, pg_get_userbyid(a.grantor) grantor, case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end grantee, a.privilege_type, a.is_grantable from pg_namespace n, aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a where n.nspname in ('public','private','storage') order by 1,3,4) x),
 'default_acl', (select json_agg(x) from (select pg_get_userbyid(d.defaclrole) role, coalesce(n.nspname,'<all schemas>') schema, d.defaclobjtype objtype, d.defaclacl::text acl from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace order by 1,2,3) x),
 'default_acl_exploded', (select json_agg(x) from (select pg_get_userbyid(d.defaclrole) role, coalesce(n.nspname,'<all schemas>') schema, d.defaclobjtype objtype, pg_get_userbyid(a.grantor) grantor, case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end grantee, a.privilege_type, a.is_grantable from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace, aclexplode(d.defaclacl) a order by 1,2,3,5,6) x),
 'buckets', (select json_agg(x order by x.id) from (select id, name, public, file_size_limit, allowed_mime_types, created_at, updated_at from storage.buckets) x),
 'migrations', (select json_agg(x order by x.version) from (select version, name, created_by from supabase_migrations.schema_migrations) x),
 'extensions', (select json_agg(x order by x.extname) from (select e.extname, e.extversion, n.nspname schema from pg_extension e join pg_namespace n on n.oid=e.extnamespace) x),
 'publications', (select json_agg(x order by x.pubname, x.schemaname, x.tablename) from (select pubname, schemaname, tablename, attnames::text attnames, rowfilter from pg_publication_tables) x),
 'publication_defs', (select json_agg(x order by x.pubname) from (select pubname, pg_get_userbyid(pubowner) owner, puballtables, pubinsert, pubupdate, pubdelete, pubtruncate from pg_publication) x),
 'event_triggers', (select json_agg(x order by x.evtname) from (select e.evtname, e.evtevent, e.evtenabled, pg_get_userbyid(e.evtowner) owner, e.evtfoid::regprocedure::text function, e.evttags from pg_event_trigger e) x)
) j
```

### Query B

```sql
select json_build_object(
 'relations', (select json_agg(x) from (select n.nspname schema, c.relname name, c.relkind kind, pg_get_userbyid(c.relowner) owner, c.relrowsecurity rls_enabled, c.relforcerowsecurity rls_forced, c.relacl::text acl, c.reloptions, case when c.relkind in ('v','m') then pg_get_viewdef(c.oid, true) end view_definition from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private','storage') and c.relkind in ('r','p','v','m','S','f') order by 1,3,2) x),
 'relation_acl_exploded', (select json_agg(x) from (select n.nspname schema, c.relname name, c.relkind kind, (c.relacl is null) acl_is_default, pg_get_userbyid(a.grantor) grantor, case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end grantee, a.privilege_type, a.is_grantable from pg_class c join pg_namespace n on n.oid=c.relnamespace, aclexplode(coalesce(c.relacl, acldefault(case when c.relkind='S' then 'S'::"char" else 'r'::"char" end, c.relowner))) a where n.nspname in ('public','private','storage') and c.relkind in ('r','p','v','m','S','f') order by 1,2,6,7) x),
 'column_acl_exploded', (select json_agg(x) from (select n.nspname schema, c.relname table_name, at.attname column_name, pg_get_userbyid(a.grantor) grantor, case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end grantee, a.privilege_type, a.is_grantable from pg_attribute at join pg_class c on c.oid=at.attrelid join pg_namespace n on n.oid=c.relnamespace, aclexplode(at.attacl) a where n.nspname in ('public','private','storage') and at.attacl is not null order by 1,2,3,5,6) x),
 'role_table_grants', (select json_agg(x) from (select table_schema, table_name, grantor, grantee, privilege_type, is_grantable from information_schema.role_table_grants where table_schema in ('public','private','storage') and grantee in ('anon','authenticated','service_role','PUBLIC','postgres') order by 1,2,4,5) x),
 'column_privileges', (select json_agg(x) from (select table_schema, table_name, column_name, grantor, grantee, privilege_type, is_grantable from information_schema.column_privileges where table_schema in ('public','private','storage') and grantee in ('anon','authenticated','service_role','PUBLIC','postgres') order by 1,2,3,5,6) x)
) j
```

### Query C

```sql
select json_build_object(
 'routines', (select json_agg(x) from (select n.nspname schema, p.proname name, pg_get_function_identity_arguments(p.oid) identity_args, p.prokind kind, pg_get_userbyid(p.proowner) owner, p.prosecdef security_definer, p.proconfig, p.proacl::text acl, (p.proacl is null) acl_is_default, l.lanname language, p.provolatile volatility, pg_get_function_result(p.oid) returns, e.extname extension from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang left join pg_depend d on d.objid=p.oid and d.classid='pg_proc'::regclass and d.deptype='e' left join pg_extension e on e.oid=d.refobjid where n.nspname in ('public','private') order by 1,2,3) x),
 'routine_acl_exploded', (select json_agg(x) from (select n.nspname schema, p.proname name, pg_get_function_identity_arguments(p.oid) identity_args, pg_get_userbyid(a.grantor) grantor, case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end grantee, a.privilege_type, a.is_grantable from pg_proc p join pg_namespace n on n.oid=p.pronamespace, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where n.nspname in ('public','private') order by 1,2,3,5,6) x),
 'routine_privileges', (select json_agg(x) from (select routine_schema, routine_name, specific_name, grantor, grantee, privilege_type, is_grantable from information_schema.routine_privileges where routine_schema in ('public','private') and grantee in ('anon','authenticated','service_role','PUBLIC','postgres') order by 1,2,3,5,6) x),
 'policies', (select json_agg(x) from (select schemaname, tablename, policyname, permissive, roles::text roles, cmd, qual, with_check from pg_policies where schemaname in ('public','private','storage') order by 1,2,3) x),
 'triggers', (select json_agg(x) from (select n.nspname schema, c.relname table_name, t.tgname trigger_name, t.tgenabled enabled, t.tgisinternal internal, t.tgfoid::regprocedure::text function, pg_get_triggerdef(t.oid, true) definition from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private','storage') and not t.tgisinternal order by 1,2,3) x),
 'internal_trigger_count', (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private','storage') and t.tgisinternal)
) j
```

### Query D

```sql
select json_build_object(
 'sequences', (select json_agg(x) from (select schemaname schema, sequencename name, sequenceowner owner, data_type, start_value, min_value, max_value, increment_by, cycle, cache_size from pg_sequences where schemaname in ('public','private','storage') order by 1,2) x),
 'sequence_ownership', (select json_agg(x) from (select n.nspname schema, s.relname sequence, tn.nspname owned_by_schema, tc.relname owned_by_table, a.attname owned_by_column, d.deptype from pg_class s join pg_namespace n on n.oid=s.relnamespace left join pg_depend d on d.objid=s.oid and d.classid='pg_class'::regclass and d.deptype in ('a','i') left join pg_class tc on tc.oid=d.refobjid left join pg_namespace tn on tn.oid=tc.relnamespace left join pg_attribute a on a.attrelid=d.refobjid and a.attnum=d.refobjsubid where s.relkind='S' and n.nspname in ('public','private','storage') order by 1,2) x),
 'identity_columns', (select json_agg(x) from (select table_schema, table_name, column_name, is_identity, identity_generation from information_schema.columns where table_schema in ('public','private','storage') and (is_identity='YES' or column_default like 'nextval%') order by 1,2,3) x),
 'types', (select json_agg(x) from (select n.nspname schema, t.typname name, t.typtype type_kind, pg_get_userbyid(t.typowner) owner, t.typcategory category, (select c.relkind from pg_class c where c.oid=t.typrelid) relkind from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname in ('public','private','storage') and t.typtype in ('e','d','c','r','m') and not (t.typtype='c' and exists (select 1 from pg_class c where c.oid=t.typrelid and c.relkind not in ('c'))) order by 1,2) x),
 'enums', (select json_agg(x) from (select n.nspname schema, t.typname enum_name, e.enumlabel label, e.enumsortorder sort_order from pg_enum e join pg_type t on t.oid=e.enumtypid join pg_namespace n on n.oid=t.typnamespace where n.nspname in ('public','private','storage') order by 1,2,4) x),
 'domains', (select json_agg(x) from (select n.nspname schema, t.typname name, format_type(t.typbasetype, t.typtypmod) base_type, t.typnotnull not_null, t.typdefault default_expr from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname in ('public','private','storage') and t.typtype='d' order by 1,2) x),
 'indexes', (select json_agg(x) from (select schemaname schema, tablename table_name, indexname index_name, indexdef definition from pg_indexes where schemaname in ('public','private','storage') order by 1,2,3) x),
 'constraints', (select json_agg(x) from (select n.nspname schema, coalesce(c.relname, tn.typname) on_object, con.conname constraint_name, con.contype type, pg_get_constraintdef(con.oid, true) definition, con.convalidated validated, con.condeferrable deferrable from pg_constraint con join pg_namespace n on n.oid=con.connamespace left join pg_class c on c.oid=con.conrelid left join pg_type tn on tn.oid=con.contypid where n.nspname in ('public','private','storage') order by 1,2,3) x),
 'columns', (select json_agg(x) from (select n.nspname schema, c.relname table_name, a.attnum ordinal, a.attname column_name, format_type(a.atttypid, a.atttypmod) data_type, a.attnotnull not_null, pg_get_expr(ad.adbin, ad.adrelid) default_expr, a.attidentity identity, a.attgenerated generated, a.attacl::text column_acl from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef ad on ad.adrelid=a.attrelid and ad.adnum=a.attnum where n.nspname in ('public','private') and c.relkind in ('r','p','v','m') and a.attnum>0 and not a.attisdropped order by 1,2,3) x),
 'private_objects', (select json_agg(x) from (select c.relkind kind, c.relname name from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' order by 1,2) x)
) j
```

