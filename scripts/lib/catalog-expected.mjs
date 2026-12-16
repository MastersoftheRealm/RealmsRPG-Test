/**
 * Project the Dec 15 catalog export, or a live catalog query of the same shape,
 * down to the in-scope expected state. Policy expressions and function bodies
 * are stored as md5 hashes. ACL text is not stored; grants are exploded
 * (grantee, privilege, grantable).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const APP_SCHEMAS = new Set(['public', 'private']);

export const EXPECTED_SECTIONS = [
  'buckets',
  'columns',
  'column_acl',
  'constraints',
  'default_acl',
  'ensure_rls',
  'enum_labels',
  'indexes',
  'policies',
  'realtime_tables',
  'relation_acl',
  'relations',
  'routine_acl',
  'routines',
  'schema_acl',
  'schemas',
  'sequence_owners',
  'sequences',
  'triggers',
  'types',
];

/** @param {unknown} text */
export function md5(text) {
  if (text == null) return null;
  return crypto.createHash('md5').update(String(text), 'utf8').digest('hex');
}

/** @param {unknown} value */
function grantable(value) {
  return value === true || value === 't' || value === 'YES' || value === 'true';
}

/** @param {Record<string, unknown>} fields */
function row(fields) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of Object.keys(fields).sort()) {
    if (fields[key] !== undefined) out[key] = fields[key];
  }
  return out;
}

/** @param {Array<Record<string, unknown>>} rows */
function sorted(rows) {
  return [...rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

/** @param {unknown} value */
function asArray(value) {
  return Array.isArray(value) ? value : [];
}

/** @param {string} dir */
export function loadExportDir(dir) {
  /** @param {string} file @param {string} key */
  function read(file, key) {
    const json = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (!(key in json)) throw new Error(`${file} is missing ${key}`);
    return json[key];
  }
  return {
    schemas: read('01_schemas_and_schema_acl.json', 'schemas'),
    schema_acl_exploded: read('01_schemas_and_schema_acl.json', 'schema_acl_exploded'),
    default_acl: read('02_default_acl.json', 'default_acl'),
    default_acl_exploded: read('02_default_acl.json', 'default_acl_exploded'),
    relations: read('03_relations.json', 'relations'),
    relation_acl_exploded: read('04_relation_acl_exploded.json', 'relation_acl_exploded'),
    column_acl_exploded: read('06_column_privileges.json', 'column_acl_exploded'),
    routines: read('07_routines.json', 'routines'),
    routine_acl_exploded: read('08_routine_privileges.json', 'routine_acl_exploded'),
    policies: read('10_policies.json', 'policies'),
    buckets: read('11_storage_buckets.json', 'buckets'),
    sequences: read('12_sequences.json', 'sequences'),
    sequence_ownership: read('12_sequences.json', 'sequence_ownership'),
    triggers: read('14_triggers_and_event_triggers.json', 'triggers'),
    event_triggers: read('14_triggers_and_event_triggers.json', 'event_triggers'),
    types: read('16_types_and_enums.json', 'types'),
    enum_labels: read('16_types_and_enums.json', 'enum_labels'),
    indexes: read('17_indexes.json', 'indexes'),
    constraints: read('18_constraints.json', 'constraints'),
    columns: read('19_columns.json', 'columns'),
    publication_tables: read('20_publications.json', 'publication_tables'),
    function_body_hashes: read('22_function_body_hashes.json', 'function_body_hashes'),
  };
}

/**
 * @param {Record<string, unknown>} raw
 */
export function normalizeCatalog(raw) {
  const hashes = new Map(
    asArray(raw.function_body_hashes).map((item) => [
      `${item.schema}.${item.name}(${item.identity_args ?? ''})`,
      item.body_hash,
    ]),
  );

  const schemas = sorted(
    asArray(raw.schemas)
      .filter((item) => APP_SCHEMAS.has(item.nspname))
      .map((item) => row({ name: item.nspname, owner: item.owner })),
  );

  const schemaAcl = sorted(
    asArray(raw.schema_acl_exploded)
      .filter((item) => APP_SCHEMAS.has(item.nspname))
      .map((item) =>
        row({
          schema: item.nspname,
          grantee: item.grantee,
          privilege: item.privilege_type,
          grantable: grantable(item.is_grantable),
        }),
      ),
  );

  const relations = sorted(
    asArray(raw.relations)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          name: item.name,
          kind: item.kind,
          owner: item.owner,
          rls_enabled: Boolean(item.rls_enabled),
          rls_forced: Boolean(item.rls_forced),
          reloptions: item.reloptions ?? null,
          view_hash: item.kind === 'v' || item.kind === 'm' ? md5(item.view_definition) : null,
        }),
      ),
  );

  const relationAcl = sorted(
    asArray(raw.relation_acl_exploded)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          name: item.name,
          kind: item.kind,
          grantee: item.grantee,
          privilege: item.privilege_type,
          grantable: grantable(item.is_grantable),
        }),
      ),
  );

  const columns = sorted(
    asArray(raw.columns)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          table: item.table_name,
          name: item.column_name,
          type: item.data_type,
          not_null: Boolean(item.not_null),
          default_expr: item.default_expr ?? null,
          identity: item.identity ?? '',
          generated: item.generated ?? '',
        }),
      ),
  );

  const columnAcl = sorted(
    asArray(raw.column_acl_exploded)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          table: item.table_name,
          column: item.column_name,
          grantee: item.grantee,
          privilege: item.privilege_type,
          grantable: grantable(item.is_grantable),
        }),
      ),
  );

  const routines = sorted(
    asArray(raw.routines)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) => {
        const id = `${item.schema}.${item.name}(${item.identity_args ?? ''})`;
        return row({
          schema: item.schema,
          name: item.name,
          identity_args: item.identity_args ?? '',
          kind: item.kind,
          owner: item.owner,
          security_definer: Boolean(item.security_definer),
          language: item.language,
          volatility: item.volatility,
          returns: item.returns,
          config: item.proconfig ?? null,
          extension: item.extension ?? null,
          body_hash: item.body_hash ?? hashes.get(id) ?? null,
        });
      }),
  );

  const routineAcl = sorted(
    asArray(raw.routine_acl_exploded)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          name: item.name,
          identity_args: item.identity_args ?? '',
          grantee: item.grantee,
          privilege: item.privilege_type,
          grantable: grantable(item.is_grantable),
        }),
      ),
  );

  const policies = sorted(
    asArray(raw.policies)
      .filter(
        (item) =>
          APP_SCHEMAS.has(item.schemaname) ||
          (item.schemaname === 'storage' && item.tablename === 'objects'),
      )
      .map((item) =>
        row({
          schema: item.schemaname,
          table: item.tablename,
          name: item.policyname,
          permissive: item.permissive,
          roles: item.roles,
          cmd: item.cmd,
          qual_hash: md5(item.qual),
          check_hash: md5(item.with_check),
        }),
      ),
  );

  const triggers = sorted(
    asArray(raw.triggers)
      .filter((item) => APP_SCHEMAS.has(item.schema) && item.internal !== true)
      .map((item) =>
        row({
          schema: item.schema,
          table: item.table_name,
          name: item.trigger_name,
          enabled: item.enabled,
          function: item.function,
          definition_hash: md5(item.definition),
        }),
      ),
  );

  const indexes = sorted(
    asArray(raw.indexes)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          table: item.table_name,
          name: item.index_name,
          definition: item.definition,
        }),
      ),
  );

  const constraints = sorted(
    asArray(raw.constraints)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          object: item.on_object,
          name: item.constraint_name,
          type: item.type,
          definition: item.definition,
          validated: Boolean(item.validated),
          deferrable: Boolean(item.deferrable),
        }),
      ),
  );

  const sequences = sorted(
    asArray(raw.sequences)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          name: item.name,
          owner: item.owner,
          data_type: item.data_type,
          start_value: String(item.start_value),
          min_value: String(item.min_value),
          max_value: String(item.max_value),
          increment_by: String(item.increment_by),
          cycle: Boolean(item.cycle),
          cache_size: String(item.cache_size),
        }),
      ),
  );

  const sequenceOwners = sorted(
    asArray(raw.sequence_ownership)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          sequence: item.sequence,
          owned_by_schema: item.owned_by_schema ?? null,
          owned_by_table: item.owned_by_table ?? null,
          owned_by_column: item.owned_by_column ?? null,
          deptype: item.deptype ?? null,
        }),
      ),
  );

  const types = sorted(
    asArray(raw.types)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          name: item.name,
          type_kind: item.type_kind,
          owner: item.owner,
          category: item.category,
          relkind: item.relkind ?? null,
        }),
      ),
  );

  const enumLabels = sorted(
    asArray(raw.enum_labels)
      .filter((item) => APP_SCHEMAS.has(item.schema))
      .map((item) =>
        row({
          schema: item.schema,
          enum_name: item.enum_name,
          label: item.label,
          sort_order: Number(item.sort_order),
        }),
      ),
  );

  const buckets = sorted(
    asArray(raw.buckets).map((item) =>
      row({
        id: item.id,
        public: Boolean(item.public),
        file_size_limit: item.file_size_limit == null ? null : Number(item.file_size_limit),
        allowed_mime_types: [...(item.allowed_mime_types ?? [])].map(String).sort(),
      }),
    ),
  );

  const realtimeTables = sorted(
    asArray(raw.publication_tables)
      .filter((item) => item.pubname === 'supabase_realtime' && item.schemaname === 'public')
      .map((item) => row({ table: item.tablename })),
  );

  const ensure = asArray(raw.event_triggers).find((item) => item.evtname === 'ensure_rls');
  const ensureRls = ensure
    ? [
        row({
          name: ensure.evtname,
          event: ensure.evtevent,
          enabled: ensure.evtenabled,
          owner: ensure.owner,
          function: ensure.function,
          tags: [...(ensure.evttags ?? [])].map(String).sort(),
        }),
      ]
    : [];

  const defaultAcl = sorted(
    asArray(raw.default_acl_exploded)
      .filter(
        (item) =>
          item.role === 'postgres' && (item.schema === 'public' || item.schema === 'private'),
      )
      .map((item) =>
        row({
          role: item.role,
          schema: item.schema,
          objtype: item.objtype,
          grantee: item.grantee,
          privilege: item.privilege_type,
          grantable: grantable(item.is_grantable),
        }),
      ),
  );

  return {
    buckets,
    columns,
    column_acl: columnAcl,
    constraints,
    default_acl: defaultAcl,
    ensure_rls: ensureRls,
    enum_labels: enumLabels,
    indexes,
    policies,
    realtime_tables: realtimeTables,
    relation_acl: relationAcl,
    relations,
    routine_acl: routineAcl,
    routines,
    schema_acl: schemaAcl,
    schemas,
    sequence_owners: sequenceOwners,
    sequences,
    triggers,
    types,
  };
}
