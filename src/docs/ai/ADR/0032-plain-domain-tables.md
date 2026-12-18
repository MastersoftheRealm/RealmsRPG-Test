# ADR-0032: Plain domain tables (retire polymorphic work metamodel)

- **Status:** Accepted (ClickUp `1dfe8wf68eg`, M4 Wave 1 Plan A)
- **Deciders:** engineering, Realms Independent Critic

## Context

Master Plan v3 §5 and the Scope Blueprint DB20 track proposed a polymorphic
`work` / `work_revision` / `personal_head` metamodel. The relational character
persistence path (ADR-0031) and M4 sequencing instead standardize on plain
Postgres tables per domain, explicit grants, and RLS in each migration.

## Decision

1. **Retire** the polymorphic work metamodel proposal. Do not add `work`,
   `work_revision`, or `personal_head` tables.
2. **Add** `public.rules_releases` (zero JSONB) for rules version metadata,
   publish state, and checksum hooks. `released_at` is required when
   `status = 'released'` (`rules_releases_released_at_required`). Task
   `1dfe8wf68ej` must compute numeric diffs from real rule data; do not trust
   self-reported `numeric_diff_count` alone.
3. **Add** `public.action_receipts` (zero JSONB) for append-only per-user
   idempotency receipts. `user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE`
   matches `sql/_TEMPLATE_new_table.sql`. Joins to legacy `text` owner columns
   require an explicit cast until `1dfe8wf5dbw`.
4. **Defer** `account_rules_selections` until before the first post-launch
   numeric rule change.
5. **Stable child row IDs** for `character_*` tables are out of scope for this
   migration: eleven of twelve ordered child tables lack a real surrogate ID
   today (`character_inventory.inventory_row_id` is the exception;
   `character_named_notes.note_id` is nullable non-unique text).
   `sync_character_child_tables` still deletes and reinserts all child rows on
   each save, so adding `DEFAULT gen_random_uuid()` without upsert semantics
   would rotate IDs every save. Stable IDs land with the save-path PR and
   upsert/round-trip semantics.
6. **No live DB apply** before ClickUp `1dfe8wf65tz` (hosted Supabase PC setup)
   completes. Any live apply needs Kadin's explicit OK after a fresh
   restore-tested PostgreSQL 17 `pg_dump` (SHA-256).

## Consequences

- Rules versioning and idempotent client actions have dedicated tables without
  new JSONB gameplay columns.
- Catalog parity, pgTAP, and grant checks must include the two new tables.
- Production rollout waits on PC setup and owner-approved backup/apply process.