# SQL — repo tooling (not a migration library)

**Schema reference:** [src/docs/SUPABASE_SCHEMA.md](../src/docs/SUPABASE_SCHEMA.md). **Generated types:** `src/types/database.types.ts` (ADR-0020).

**Source of truth:** The live Supabase database on RealmsRPG-Test and the migration history in `supabase_migrations.schema_migrations`. Applied schema is replayed from versioned files in [`supabase/migrations/`](../supabase/migrations/). This `sql/` folder holds owner-run data fixes, ADR-0031 relational rollout scripts, verification SQL, and pgTAP tests—not a second migration library.

Historical one-off SQL was removed **2026-10-29** (owner-approved cleanup) and wave-1 audit files **2026-11-01** after a line-by-line match against live (backup taken); use **git history** if you need the old file text.

**What remains here:**

| Path | Purpose |
|------|---------|
| [`_TEMPLATE_new_table.sql`](_TEMPLATE_new_table.sql) | Required pattern for any **new** `public` table in a migration: RLS, policies, and explicit `GRANT` in the same file. CI grant check scans changed `sql/**/*.sql` (except this template) and changed `supabase/migrations/**/*.sql` except the three MPv3 baseline files (`20261216000000_baseline.sql`, `20261216000100_grants.sql`, `20261216000101_storage.sql`). |
| [`characters-relational-*.sql`](characters-relational-audit.sql) | ADR-0031 relational character expansion, compatibility and contract migrations, RPCs, verification, and rollback-safe smoke tests. The compatibility stage was applied to production on 2026-11-08; the contract/drop stage was applied to RealmsRPG-Test on 2026-11-30 after a pre-contract backup (public-schema connector export at 10:20 PM ET, not a restore-tested PostgreSQL 17 `pg_dump`) and explicit approval (recorded as `20261201032113`). |
| [`characters-direct-write-deny.sql`](characters-direct-write-deny.sql) | Removes owner INSERT/UPDATE RLS on `public.characters` so saves must use the relational RPCs. Keep SELECT and DELETE. **Rollback:** commented block at the bottom of that file (not a second migration). **Lock:** policy DDL only — no `ACCESS EXCLUSIVE` table lock (unlike the contract stage). After apply, update [`src/docs/SUPABASE_SCHEMA.md`](../src/docs/SUPABASE_SCHEMA.md) character RLS prose and refresh types when credentials are available. Smoke test: [`characters-direct-write-deny-test.sql`](characters-direct-write-deny-test.sql). |
| [`vtt-v1-tabletop.sql`](vtt-v1-tabletop.sql) | Virtual tabletop schema for branch-local development. Verify target state and obtain approval before applying outside the branch's local database. |
| [`codex-rename-source.sql`](codex-rename-source.sql) | Admin utility: replaces `public.rename_codex_source` only. Safe to re-run on non-prod when Kadin approves; first real rename is a live data change and needs a backup. |
| [`codex-category-offense-to-offensive.sql`](codex-category-offense-to-offensive.sql) | One-time data fix: `codex_feats` / `codex_parts` category `Offense` → `Offensive`. **Apply before** deploying app code that drops the feat category rewrite. Not applied from CI. |
| [`role-quota-atomic.sql`](role-quota-atomic.sql) | `user_profiles` row lock + `assert_account_create_quota`, quota-aware `create_character_relational` and `insert_user_library_row_with_quota`. **Applied** on RealmsRPG-Test after explicit OK and backup; do not replay. |
| [`characters-inventory-row-id.sql`](characters-inventory-row-id.sql) | Adds `inventory_row_id` (uuid) to `character_inventory` with backfill. |
| [`characters-inventory-row-id-rollback.sql`](characters-inventory-row-id-rollback.sql) | Rollback for row-id migration (explicit OK + backup only). |
| [`characters-inventory-cas-patch-86e3juw0a.sql`](characters-inventory-cas-patch-86e3juw0a.sql) | Inventory CAS helper functions only. |
| [`characters-inventory-cas-patch-rollback.sql`](characters-inventory-cas-patch-rollback.sql) | Rollback step 2: drop CAS helper functions. |
| [`characters-inventory-full-rollback.sql`](characters-inventory-full-rollback.sql) | **Full undo order** (deploy revert → CAS rollback → master expand/cutover/read/write @ `8ae31ecd` → row-id rollback). |

**Inventory CAS forward apply** (named backup first; relational compatibility stage already live on production):

1. `characters-inventory-row-id.sql`
2. `characters-inventory-cas-patch-86e3juw0a.sql`
3. `characters-relational-expand.sql`
4. `characters-relational-cutover.sql` *(required immediately after expand — restores RPC-write skip on compat sync trigger)*
5. `characters-relational-read-rpc.sql`
6. `characters-relational-write-rpc.sql`
7. Merge and deploy the matching app build.

Automated proof: `npm run test:inventory-cas-pgtap` (local Supabase after `supabase db reset`).

**Relational characters (ADR-0031):** Run
[`characters-relational-audit.sql`](characters-relational-audit.sql) read-only
against the target database first. After explicit high-risk approval, apply the
expansion and compatibility phase in this order:

1. [`characters-relational-expand.sql`](characters-relational-expand.sql)
2. [`characters-relational-expand-verify.sql`](characters-relational-expand-verify.sql)
3. [`characters-relational-cutover.sql`](characters-relational-cutover.sql)
4. [`characters-relational-read-rpc.sql`](characters-relational-read-rpc.sql)
5. [`characters-relational-write-rpc.sql`](characters-relational-write-rpc.sql)
6. [`characters-relational-cutover-test.sql`](characters-relational-cutover-test.sql)

After the compatibility stage is live and application saves use the relational RPCs, apply
[`characters-direct-write-deny.sql`](characters-direct-write-deny.sql) and
[`characters-direct-write-deny-test.sql`](characters-direct-write-deny-test.sql) to close the
parent-row PostgREST bypass without waiting for the contract/drop stage. The contract migration
repeats the same policy drops idempotently. Undo uses the commented rollback at the bottom of
`characters-direct-write-deny.sql`. The deny migration holds only brief catalog locks on policy
objects; it does not take the contract stage’s exclusive lock on `public.characters`. After a
successful apply, update `src/docs/SUPABASE_SCHEMA.md` so the documented character RLS policies
match live (owner INSERT/UPDATE removed; SELECT and DELETE unchanged).

The compatibility smoke test rolls back its fixtures and covers mirror/lock parity, direct
child-write denial, and atomic campaign character join/add/remove/read paths.
The write phase first rebuilds every existing compatibility mirror from the
relational reader without changing its authoritative `updated_at` lock value.
The compatibility phase intentionally retains the legacy column for rollback.
Use the expansion verifier plus the cutover smoke test before application QA.
This six-file compatibility stage was applied successfully to RealmsRPG-Test on
2026-11-08. Do not replay it as part of the contract deployment; verify the live
state and continue with application QA/deployment.

After parity QA, deploy the relational-only application code in this branch.
That code never reads or writes the legacy character column. With another
read-only audit, Kadin's explicit approval, and a fresh backup (a PostgreSQL 17
`pg_dump` of schema and data in custom format that has been restore-tested, then
uploaded to Drive Realms Restricted > Database Backups (folder
`1trrTDJlbXBoKrJlDcTyQxlDvrHID_Mlp`, owner-only, with the sha256 recorded) before
any database change; not a connector or data-only export), apply:

1. [`characters-relational-contract.sql`](characters-relational-contract.sql)
2. [`characters-relational-contract-test.sql`](characters-relational-contract-test.sql)

The contract migration takes an exclusive character-table lock, refuses to
continue unless every stored document exactly matches the relational reader,
removes the compatibility trigger, replaces the create/apply/provision RPCs,
and drops the legacy column in one transaction. The contract smoke test proves
create, idempotent replay, patch, provision, and relational reads without that
column. No application code deployment is required between contract and drop;
the drop is part of the contract transaction. Recovery after it requires the
fresh pre-contract backup.

This contract stage was applied successfully to RealmsRPG-Test on 2026-11-30 (America/New_York) after a pre-contract backup (public-schema connector export at 10:20 PM ET, not a restore-tested PostgreSQL 17 `pg_dump`) and explicit approval, recorded as `20261201032113`. `characters.data` and `sync_character_data_compat` are gone. Do not replay it against production; recovery would require the pre-contract backup. Types were refreshed in the follow-up PR.

**`supabase_migrations.schema_migrations`:** After the MPv3 1A baseline, local `supabase db reset` applies every file under `supabase/migrations/` and records those versions. The live hosted table is the applied-history catalog for production; do not infer applied versions from this `sql/` folder.

---

## Catalog parity (`supabase/migrations/`)

| Command | What it does |
|---------|--------------|
| `npm run db:diff` | After `supabase db reset`, compares the local catalog to `scripts/fixtures/catalog-expected-2026-12-15.json`; exits non-zero on drift. |
| `npm run db:check-codex-drift` | Scans `codex_change_logs` for suspicious nulling. |

CI runs parity, synthetic-seed pgTAP (`sql/tests/seed_synthetic.sql`), seed-guard failure probes, migration replay pgTAP, and inventory CAS pgTAP in one local Supabase stack (`ai-task-verifier.yml`).

After `supabase db reset`, `supabase/seed.sql` inserts three `@example.test` users, profiles, a minimal campaign/character, and leaves `core_rules` / `role_policies` / codex tables empty. Re-applying `supabase/seed.sql` is idempotent.

**After a live schema change:** Add a new file under `supabase/migrations/`, update `SUPABASE_SCHEMA.md` and types (`npm run db:types`), and refresh the catalog fixture when the export changes. Do not re-run deleted migration files against production. Approvals: `AGENTS.md` (Database safety).

### Rules publish guard (M4)

Until accept-or-defer ships, numeric rule changes cannot be released. After the RM-09 single-writer lock, live rule tables also reject content INSERT, UPDATE, and DELETE with SQLSTATE `PGR01` (`RULES_RELEASE_REQUIRED:`) unless a release or the owner bypass is active. Metadata-only updates of image, listing, and source columns stay allowed.

**Owner / migration bypass** (same transaction; keep the row through COMMIT):

```sql
BEGIN;
INSERT INTO private.rules_guard_bypass (txid) VALUES (txid_current());
-- numeric data change, including archetype levels and rules_releases
COMMIT;
```

Do not DELETE the bypass row before COMMIT. The deferred `codex_archetype_levels` check runs at commit and must still see the row. A leftover row cannot open a later transaction because the next `txid_current()` is different. Optional cleanup after COMMIT: `DELETE FROM private.rules_guard_bypass WHERE txid <> txid_current();`.

**Restore** (`postgres` is not superuser, so `pg_restore --disable-triggers` fails). As `postgres`, disable USER triggers on the guarded tables, restore, re-enable, then re-run `sql/tests/m4_publish_guard_pgtap.sql`.

### Rules release workspace (M4 RM-09 PR 1)

Private prep, approval, and release live in `supabase/migrations/20261221000000_m4_rm09_rules_release_workspace.sql`. Workflow RPCs are `SECURITY DEFINER` and `service_role` EXECUTE only. `service_role` cannot write `public.rules_releases` directly. PR 2 turns on the single-writer lock. pgTAP: `sql/tests/m4_rm09_rules_release_pgtap.sql`.

### Single-writer lock (M4 RM-09 PR 2)

`supabase/migrations/20261222000000_m4_rm09_single_writer_lock.sql` refuses live content `INSERT` / `UPDATE` / `DELETE` on the 17 rule tables with SQLSTATE `PGR01` and prefix `RULES_RELEASE_REQUIRED:` unless `private.rules_in_release()` or `private.rules_guard_bypassed()`. Metadata-only `UPDATE` of `image_id`, `image_url`, `catalog_listing`, `source`, `sources`, and `updated_at` stays allowed. The unused PR 1 helpers `private.rules_release_col_list`, `private.rules_release_insert_cols`, and `private.rules_release_content_cols` are dropped. `rules_release_withdraw` refuses baseline `soc-v1`. pgTAP: `sql/tests/m4_rm09_single_writer_pgtap.sql`.

---

## Applying changes to the database

1. Draft idempotent SQL as a new `supabase/migrations/<timestamp>_<name>.sql` (copy [`_TEMPLATE_new_table.sql`](_TEMPLATE_new_table.sql) patterns for new tables).
2. **Kadin explicit OK** and a fresh backup before any production write ([`AGENTS.md`](../AGENTS.md) Database safety, [`realms-codex-data.mdc`](../.cursor/rules/realms-codex-data.mdc)).
3. Apply with Supabase CLI `db push` / `migration repair` on the approved project per the release runbook—not ad-hoc Dashboard SQL.
4. Update `SUPABASE_SCHEMA.md`, regenerate types, and extend the catalog fixture when intentional drift is shipped.

Codex **data** edits follow the same owner gate. `codex-category-offense-to-offensive.sql` ships with the code that stops normalizing feat categories in the app; run the SQL before that deploy.

---

## Best practices

1. **Back up** before any migration (same fresh-backup standard as step 2 above).
2. **Do not** paste deleted historical SQL into production — many scripts were superseded and re-running them would undo later security fixes.
3. **New `public` tables:** RLS + policies + `GRANT` in the **same migration file** as `CREATE TABLE`. CI: `npm run tasks:check-sql-grants` on changed `sql/` and `supabase/migrations/` paths (the three MPv3 baseline migrations above are excluded); the full-tree grant check scans only top-level `sql/*.sql`.
4. **No new `json`/`jsonb` on gameplay tables:** CI runs `npm run tasks:check-jsonb-columns` on **newly added** `supabase/migrations/*.sql` only. Every `public` table is treated as gameplay unless its name is in the non-gameplay allowlist: `admin_role_audit`, `codex_change_logs`, `realms_images`, `realms_image_categories`, `usernames`, `user_profiles` (`role_policies` is gameplay). `CREATE TEMP`/`TEMPORARY TABLE` and `LANGUAGE plpgsql` `SELECT ... INTO` local variables are not permanent gameplay tables. Top-level `SELECT ... INTO` a public table, `LANGUAGE sql` `SELECT ... INTO`, `CREATE TABLE`/`ALTER TABLE` on gameplay tables (including inside function bodies), and `EXECUTE` of those statements still fail. Owner-run scripts under top-level `sql/` are outside `supabase/migrations` and are not scanned by this gate.
5. **Drop legacy:** `DROP TABLE IF EXISTS public._prisma_migrations;` — safe if Prisma was removed.