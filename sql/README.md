# SQL — repo tooling (not a migration library)

**Schema reference:** [src/docs/SUPABASE_SCHEMA.md](../src/docs/SUPABASE_SCHEMA.md). **Generated types:** `src/types/database.types.ts` (ADR-0020).

**Source of truth:** The live Supabase database on RealmsRPG-Test, including which migrations have been applied (`supabase_migrations.schema_migrations`). Table/column documentation lives in `src/docs/SUPABASE_SCHEMA.md`. This folder no longer stores one-off migrations or replay scripts after they were applied. Historical SQL was removed **2026-10-29** (owner-approved cleanup) and wave-1 audit files `0001` / `0002` **2026-11-01** after a line-by-line match against live (backup taken); use **git history** if you need the old file text. The committed `schema/0000_baseline_*` snapshot stays until a deliberate `npm run db:baseline:update` refresh (`db:diff` compares live against it).

**What remains here:**

| Path | Purpose |
|------|---------|
| [`_TEMPLATE_new_table.sql`](_TEMPLATE_new_table.sql) | Required pattern for any **new** `public` table: RLS, policies, and explicit `GRANT` in the same file. CI scans changed `sql/**/*.sql` (except this template and `schema/` baselines). |
| [`characters-relational-*.sql`](characters-relational-audit.sql) | ADR-0031 relational character expansion, compatibility and contract migrations, RPCs, verification, and rollback-safe smoke tests. The compatibility stage was applied to production on 2026-11-08; the contract/drop stage was applied to RealmsRPG-Test on 2026-11-30 after a pre-contract backup (public-schema connector export at 10:20 PM ET, not a restore-tested PostgreSQL 17 `pg_dump`) and explicit approval (recorded as `20261201032113`). |
| [`characters-direct-write-deny.sql`](characters-direct-write-deny.sql) | Removes owner INSERT/UPDATE RLS on `public.characters` so saves must use the relational RPCs. Keep SELECT and DELETE. **Rollback:** commented block at the bottom of that file (not a second migration). **Lock:** policy DDL only — no `ACCESS EXCLUSIVE` table lock (unlike the contract stage). After apply, update [`src/docs/SUPABASE_SCHEMA.md`](../src/docs/SUPABASE_SCHEMA.md) character RLS prose and refresh types/baseline when credentials are available. Smoke test: [`characters-direct-write-deny-test.sql`](characters-direct-write-deny-test.sql). |
| [`vtt-v1-tabletop.sql`](vtt-v1-tabletop.sql) | Virtual tabletop schema for branch-local development. Verify target state and obtain approval before applying outside the branch's local database. |
| [`campaign-rolls-relational-*.sql`](campaign-rolls-relational-expand.sql) | Pending campaign-roll expansion and final contract: validates and copies legacy `data`, verifies exact parity, switches reads/writes to scalar columns plus ordered dice rows, and atomically drops the JSONB column. Not applied. |
| [`codex-rename-source.sql`](codex-rename-source.sql) | Admin utility: replaces `public.rename_codex_source` only. Safe to re-run on non-prod when Kadin approves; first real rename is a live data change and needs a backup. |
| [`codex-category-offense-to-offensive.sql`](codex-category-offense-to-offensive.sql) | One-time data fix: `codex_feats` / `codex_parts` category `Offense` → `Offensive`. **Apply before** deploying app code that drops the feat category rewrite. Not applied from CI. |
| [`role-quota-atomic.sql`](role-quota-atomic.sql) | `user_profiles` row lock + `assert_account_create_quota`, quota-aware `create_character_relational` and `insert_user_library_row_with_quota`. Apply after explicit OK and backup. |
| [`characters-inventory-row-id.sql`](characters-inventory-row-id.sql) | Adds `inventory_row_id` (uuid) to `character_inventory` with backfill. |
| [`characters-inventory-row-id-rollback.sql`](characters-inventory-row-id-rollback.sql) | Rollback for row-id migration (explicit OK + backup only). |
| [`characters-inventory-cas-patch-86e3juw0a.sql`](characters-inventory-cas-patch-86e3juw0a.sql) | Inventory CAS helper functions only. |
| [`characters-inventory-cas-patch-rollback.sql`](characters-inventory-cas-patch-rollback.sql) | Rollback step 2: drop CAS helper functions. |
| [`characters-inventory-full-rollback.sql`](characters-inventory-full-rollback.sql) | **Full undo order** (deploy revert → CAS rollback → master expand/cutover/read/write @ `8ae31ecd` → row-id rollback). CI: `inventory_cas_pgtap_post_rollback.sql`. |

**Inventory CAS forward apply** (named backup first; relational compatibility stage already live on production):

1. `characters-inventory-row-id.sql`
2. `characters-inventory-cas-patch-86e3juw0a.sql`
3. `characters-relational-expand.sql`
4. `characters-relational-cutover.sql` *(required immediately after expand — restores RPC-write skip on compat sync trigger)*
5. `characters-relational-read-rpc.sql`
6. `characters-relational-write-rpc.sql`
7. Merge and deploy the matching app build.

Automated proof: `npm run test:inventory-cas-pgtap`.
| [`schema/0000_baseline_2026-12-01.sql`](schema/0000_baseline_2026-12-01.sql) | Committed `pg_dump --schema-only --no-owner` snapshot of live RealmsRPG-Test (ACLs included; `npm run db:diff` compares against this). |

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

This contract stage was applied successfully to RealmsRPG-Test on 2026-11-30 (America/New_York) after a pre-contract backup (public-schema connector export at 10:20 PM ET, not a restore-tested PostgreSQL 17 `pg_dump`) and explicit approval, recorded as `20261201032113`. `characters.data` and `sync_character_data_compat` are gone. Do not replay it against production; recovery would require the pre-contract backup. Types and the committed schema baseline were refreshed in the follow-up PR.

**Relational campaign rolls:** Apply
[`campaign-rolls-relational-expand.sql`](campaign-rolls-relational-expand.sql)
to a backed-up target first. It backfills scalar roll columns and ordered
`campaign_roll_dice` rows, then exposes the typed transactional RPC while
maintaining a temporary rollback mirror. Deploy and QA the relational-only
application against that compatibility phase. When parity checks pass, apply:

1. [`campaign-rolls-relational-expand-test.sql`](campaign-rolls-relational-expand-test.sql)
2. [`campaign-rolls-relational-contract.sql`](campaign-rolls-relational-contract.sql)
3. [`campaign-rolls-relational-contract-test.sql`](campaign-rolls-relational-contract-test.sql)

The contract migration repeats scalar and dice parity under an exclusive lock,
removes the compatibility path, drops `campaign_rolls.data`, and adds one
transactional RPC for parent and dice inserts. The smoke test rolls back its
fixtures and verifies the column removal, ordered-dice round trip, RLS-backed
authenticated insert, and rejection of partial/mismatched dice arrays.

**`supabase_migrations.schema_migrations`:** After a reset around **2026-09-26**, the live table has **11 rows** through `20261029140801_drop_empty_content_schema`. The checkout intentionally retains only the two baseline migration files, so use the live migration table—not this folder or older docs—as the applied-history catalog.

---

## Drift detection (`schema/`)

| Command | What it does |
|---------|--------------|
| `npm run db:diff` | Compares live schema to the committed baseline; exits non-zero on drift. |
| `npm run db:baseline:update` | Writes a fresh `0000_baseline_<date>.sql` after Kadin-approved work and `DIRECT_URL`. |
| `npm run db:check-codex-drift` | Scans `codex_change_logs` for suspicious nulling. |

Requires `DIRECT_URL` (or `DATABASE_URL`) and matching `pg_dump` major version. Neither command is a PR gate.

**After a live change:** Update `SUPABASE_SCHEMA.md` and types (`npm run db:types`), then regenerate the baseline in a separate owner-run pass. Do not re-run deleted migration files against production. Approvals: `AGENTS.md` (Database safety).

---

## Applying changes to the database

1. Draft idempotent SQL (copy [`_TEMPLATE_new_table.sql`](_TEMPLATE_new_table.sql) for new tables).
2. **Kadin explicit OK** and a fresh backup before any production write ([`AGENTS.md`](../AGENTS.md) Database safety, [`realms-codex-data.mdc`](../.cursor/rules/realms-codex-data.mdc)).
3. Apply via Supabase MCP `apply_migration` or Dashboard on the approved project.
4. Update `SUPABASE_SCHEMA.md`, regenerate types, and refresh the baseline when credentials are available.

Codex **data** edits follow the same owner gate. `codex-category-offense-to-offensive.sql` ships with the code that stops normalizing feat categories in the app; run the SQL before that deploy.

---

## Best practices

1. **Back up** before any migration (same fresh-backup standard as step 2 above).
2. **Do not** paste deleted historical SQL into production — many scripts were superseded and re-running them would undo later security fixes.
3. **New `public` tables:** RLS + policies + `GRANT` in the **same file** as `CREATE TABLE`. CI: `npm run tasks:check-sql-grants`.
4. **Drop legacy:** `DROP TABLE IF EXISTS public._prisma_migrations;` — safe if Prisma was removed.
