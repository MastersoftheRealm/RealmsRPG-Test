# Scripts

| Script | Purpose | When to run |
|--------|---------|-------------|
| **supabase-backup.ps1** | Full Postgres dump (roles, schema, data) to `backups/supabase-<timestamp>/`. Database only — not Storage. Verifies every output file before printing SUCCESS; exits non-zero and renames the folder to `-FAILED` otherwise. Tool output goes to `backup.log`. | `npm run db:backup`. Requires `DATABASE_URL` in `.env.local` or `.env`; use `DIRECT_URL` (port 5432) when set. Needs `pg_dump` on PATH (or Supabase CLI + Docker). |
| **supabase-storage-backup.js** | Download Storage objects to `backups/storage-<timestamp>/` (all four buckets: `portraits`, `profile-pictures`, `codex-art`, `vtt-maps`). A failing bucket does not abort the rest, but the run exits non-zero. | `npm run storage:backup`. Requires `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Optional `STORAGE_BACKUP_BUCKETS=b1,b2`. |
| **seed-core-rules.js** | Export embedded `CORE_RULES` to `data/core-rules/*.json`. | `node scripts/seed-core-rules.js --export-json` only. No database writes. |
| **generate-db-types.mjs** | Regenerates `src/types/database.types.ts` from a Supabase project (`supabase gen types typescript --schema public`). Prepends a do-not-edit header. | `npm run db:types`. Requires `SUPABASE_PROJECT_ID` and network + Supabase CLI via npx. See ADR-0020. |
| **check-catalog-parity.mjs** | After `supabase db reset`, compares the local catalog to `scripts/fixtures/catalog-expected-2026-12-15.json`. | `npm run db:diff`. Local Supabase only (reads `DB_URL` from `supabase status`). See [sql/README.md](../sql/README.md) § Catalog parity. |
| **db-local-reset.mjs** | Runs `supabase db reset` only after `assertLocalDatabaseUrl` accepts `DB_URL` (loopback host + `[db].port` from `supabase/config.toml`). | `npm run db:local:reset`. Local Supabase only. |
| **check-migration-immutable.mjs** | Fails when a PR edits, deletes, renames, or back-dates files under `supabase/migrations/`. | `node scripts/check-migration-immutable.mjs` (CI + unit test `scripts/check-migration-immutable.test.mjs`). |
| **check-codex-drift.mjs** | Scan `codex_change_logs` for fields that went value → null **without** the null being recorded in `changed_fields` (collateral loss, not a deliberate edit). | `npm run db:check-codex-drift`. Manual/scheduled — needs DB credentials, so it is deliberately not a PR gate. |
| **provision-e2e-baseline.js** | Create/update E2E test user + deterministic character/campaign for Playwright auth baselines (TASK-385). | `npm run e2e:provision`. Requires `SUPABASE_SERVICE_ROLE_KEY`, `E2E_TEST_EMAIL`, `E2E_TEST_PASSWORD`. **Exits non-zero** if `NEXT_PUBLIC_SUPABASE_URL` targets the live production Supabase project (CONFIG-015; see `scripts/lib/supabase-production-url.mjs`). |
| **check-contrast.mjs** | WCAG-AA contrast check of every semantic fg/bg token pair in both themes. | `npm run verify:contrast`. |
| **check-task-id-ratchet.mjs** | C4 count ratchet: per-file baselines for task/audit tags in `src/`, `scripts/`, `sql/` (non-test, non-markdown). Fails when any count rises or a new scoped file contains tags. | `npm run tasks:task-id-ratchet` (also runs at end of `npm run lint`). Lower baseline after tag cleanup: `npm run tasks:task-id-ratchet:update`. |
| **check-test-source-read-ratchet.mjs** | C3 count ratchet: per test file (`*.test.*`, `*.spec.*`, `*.pw.ts` under `src/`, `tests/`, `scripts/`), counts `readFileSync` / `readFile` / `fs.readFile` / `fs.promises.readFile` / `require.resolve` call sites that target `src/`, `scripts/`, `sql/`, or `.github/`. New tests must have zero; existing baselines may not grow. | `npm run tasks:test-source-read-ratchet` (also runs at end of `npm run lint`). After converting tests to behavior assertions: `npm run tasks:test-source-read-ratchet:update`. **Limit:** reads inside a shared helper imported from another module are not seen (only the test/Playwright file body is scanned). |
| **check-knip-ratchet.mjs** | Two knip passes against `knip-ratchet-baseline.json`, updated together. Default pass: unused export and exported-type counts from `npx knip --reporter json` are the integer pair (`unusedExports` / `unusedTypes`, 0/0) and must not rise. Production pass: `knip --production --include exports,types,files` is an exact set of `{file, name, kind}` rows (`export`, `type`, or `file`). A new name fails. A name knip no longer reports fails until the baseline is rewritten. `src/test-helpers/` and `*.fixture.ts` are outside the production pass. The six `kind: "file"` paths are imported by tests and by no production file. The production array may grow only in a PR that names every added entry and why in its body (constitution item 6); a cleanup PR that removes a name updates the array in the same PR. | `npm run tasks:knip-ratchet` (also runs at end of `npm run lint`). Both passes rewrite together: `npm run tasks:knip-ratchet:update`. |
| **mobile-audit-auth.mjs** | Authenticated mobile UX audit (E2E login). `--only sheet` also measures C1 panel heights, C4 dock/FAB/modal-footer overlaps, and tour Next vs dock/FAB at 360/390 plus desktop 1280. | `node scripts/mobile-audit-auth.mjs [--base http://localhost:3000] [--only sheet]`. Requires `E2E_TEST_EMAIL` / `E2E_TEST_PASSWORD` in `.env.local` and a running server. |
| **mobile-slices.mjs** | Capture one route as readable viewport-height slices with rule-breaking controls outlined (red = under 44px, orange = text overflowing its box). | `node scripts/mobile-slices.mjs /creature-creator 6 390`. |
| **mobile-compare.mjs** | Measure control-height distribution, list-row height, and chrome-before-content on Realms codex/library list pages (localhost only — no third-party scraping). | `node scripts/mobile-compare.mjs`. Needs a running server on port 3100 (or edit targets). |
| **verify:responsive** | Multi-width layout gate (ADR-0023): 12 guest routes × 360/390/768/1024/1280/1440. Fails when overflow, clip-without-ellipsis, placeholder clipping, or fixed-element collision counts *increase* vs `tests/visual/responsive-baseline.json`. | `npm run verify:responsive`. Update: `npm run verify:responsive:update` (`--workers=1`). Wired in `ui-verify.yml`. |

### Count ratchets (C3 / C4) — lowering baselines

After a cleanup PR removes task tags or source-text reads, run the matching `:update` npm script and commit the baseline JSON diff. **Known limit:** a baseline entry can be raised by hand; only review of the baseline diff catches that (there is no automatic check against `master` totals).

## Git hooks

Husky (`core.hooksPath=.husky/_`):

| Hook | Runs | Skip |
|------|------|------|
| `pre-commit` | `lint-staged` → ESLint `--fix --max-warnings 0` on staged JS/TS. | `git commit --no-verify` |
| `pre-push` | Nothing. Typecheck and the unit suite run in CI (`ai-task-verifier.yml`). | — |

Typecheck is not a local pre-push hook. `typecheck-staged.mjs` was already removed
because a staged-only config could not see consumers of a changed type. CI runs
`npm run typecheck` and `npm test` on the pull request.

**Database schema:** See [src/docs/SUPABASE_SCHEMA.md](../src/docs/SUPABASE_SCHEMA.md). SQL policy and drift tooling: [sql/README.md](../sql/README.md). Live writes: [src/docs/ai/guide/07-database-operations.md](../src/docs/ai/guide/07-database-operations.md).

**Linting:** These Node scripts use CommonJS `require()`. Root `eslint.config.mjs` turns off `@typescript-eslint/no-require-imports` for `scripts/**` so `npm run lint` stays clean without converting seeds to ESM.

**Removed / legacy:** One-off task replay/verify scripts, `inject-env-vanilla.js`, `typecheck-staged.mjs`, and other completed migration helpers — removed; git history preserves them.
