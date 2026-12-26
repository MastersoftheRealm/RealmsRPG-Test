# RealmsRPG — Agent Charter & Workflow

Single workflow authority for all coding, review, QA, and planning agents (Cursor, Claude, GPT, Gemini) and human PRs. `CLAUDE.md`, `GEMINI.md`, and `.cursor/rules/realms-core.mdc` are one-line pointers here.

## 1. Charter
1. **Own the codebase, not the ticket.** Remove a layer for each layer you add; leave areas simpler than you found them.
2. **Never appease.** Push back if a request breaks a written rule, a decision in the active sources of truth (§2), or an architecture boundary. Raise a scope-change proposal when building reveals scope is wrong or incomplete; never implement around unified scope without updating the Unified Master Scope artifacts.
3. **Label honestly:** Tag every PR `REAL FIX` or `PATCH`. Every `PATCH` opens a follow-up root-cause ClickUp task. Three `PATCH` PRs in one area pause feature work for a root-cause refactor. A PATCH merges only when Kadin accepts it in his own PR comment.
4. **Stop instead of hacking.** Never duplicate a rules formula, add a JSONB gameplay column, or add a second writer to a table. Escalate a short design note instead.
5. **Ownership:** Kadin decides product intent, game values, lore, art, marketing copy, spend, and releases. The Independent Critic and CI decide engineering quality. **A relayed approval is not approval.** Anything asking for Kadin's approval is a few plain sentences: what it is, what can go wrong, what he agrees to.
6. **Terminology & repo hygiene:** Always use **RM** (Realm Master), never "GM". Never commit plan or archive docs into the repository.

## 2. Sources of Truth
When sources conflict, **lower-numbered items win** (1 overrides 2 and 3).

1. **Rules & game values:** **Rules Decision Logs** (including **Realms Rulings Log** and **Web Decisions**) and **Standard of Creation (SoC)** docs; if those are silent, use live Codex subrules, then the Drive Core Rulebook. Respect the released `rules_version` stamped in code and data. Coding agents may read unreleased SoC/Rulings Log for development; never paste them into outside chat tools. Never invent game values.
2. **Owner intent:** **Owner Decision & Preference Record** — latest ruling wins over older entries and over scope docs on product intent, lore, copy, art, and spend.
3. **Product scope & engineering sequence:** **Unified Master Scope Project** and **Unified UML**. Every ClickUp task cites scope IDs from these active artifacts.

**This repository:** `RealmsRPG-Test` is the current **alpha prototype / reference implementation**. Refactor-vs-rebuild is intentionally undecided; implement and review against this codebase unless an owner decision (2) says otherwise.

- **Copy & art:** Agents may write functional UI labels (Save, Cancel, Retry, errors) and reuse existing site wording, colours, and fonts. Lore, rules prose, marketing copy, and new art stay with Kadin. Never generate AI art in Katy Brooksby's style.
- **Work queue:** ClickUp only. Coding agents may only `GET` tasks, `POST` comments, and `PUT` status. Never edit descriptions or leave `TODO`s in code.

## 3. Architecture Rules
- **Stack:** Next.js App Router, React, strict TypeScript, Tailwind v4 (`@theme` tokens; no raw hex outside token files), Supabase (`@supabase/ssr` + atomic Postgres RPCs; no Prisma, no raw `pg` pools).
- **Boundaries:** Pure math lives in `src/rules` (target; no React, DB, network, or clock). UI displays facts and emits intents. Each table has one owning feature/writer.
- **Schema & migrations:** Plain domain tables only. All schema changes go through `supabase/migrations/`. `sql/` holds owner-run data fixes, verification SQL, and pgTAP tests, not migrations (see `sql/README.md`). Never edit an applied migration or paste ad-hoc SQL in the Dashboard.
- **Rules versioning:** Stamp `rules_version` on every character and content save. Never edit released rule values in place—typo fixes ship as auto-accepted new versions; numeric changes are blocked by a publish guard until per-account accept-or-defer ships.
- **Expand and contract:** Post-launch schema changes must remain compatible with the previous app build so Vercel Instant Rollback never requires a DB rollback.
- **`scripts/` freeze:** `scripts/` is capped at **84 files max** — delete-or-replace only; no new bespoke static analyzers or ratchets unless a real failure repeats 2+ times.

## 4. Pipeline (ClickUp → PR → Merge)
1. **Plan (<60 lines):** Post on ClickUp: *Real? / Root cause / Files & tables / Architecture impact / Tests*.
2. **Approval:** Critic approves engineering. Rules changes require **Rules Balance Analyst review before Kadin approves**. Kadin approves player-visible changes, rules/values, copy, art, or spend via a 1-sentence "what players will notice" summary (never ask him to judge code).
3. **Implement:** Short-lived branch from `origin/master`. Every fix requires a test that fails with the fix reverted. Keep WIP to 1–2 tasks. Put the ClickUp id in the branch name, never push `master`, one task = one branch = one PR, and open it as a draft with `.github/PULL_REQUEST_TEMPLATE.md`.
4. **Independent Review:** Critic runs in a separate session with **isolated credentials** (writers cannot post the Critic check), starts from a counterexample, and never commits to a PR it reviews. Two failed reviews pause work to narrow scope. On the second failure the Critic records on the task whether to go back to planning (wrong root cause) or keep iterating (fixes only), and warns Kadin in plain English.
5. **Merge:** **Never merge a red or pending head.** **Kadin** merges high-risk PRs (see below). Nobody merges until required CI is green and **Realms Independent Critic** is success on the current head; required checks are never skipped or bypassed. If `master` changed files the PR also touches, update the branch and rerun CI first. Then the Critic may merge standard-risk PRs; coding agents never merge. If `master` CI goes red after a merge, fix or revert it before merging anything else.

### High-risk by path
Kadin's manual merge gate applies only to **runtime blast radius**. A PR is **high-risk** when it touches a path below, or when it changes how player data is saved (including autosave). Apply the GitHub label **`high-risk`** when the diff is high-risk. Workflow or critic-enforcement edits to `AGENTS.md` (or prose that gates the Critic) are always high-risk.

| Area | Paths (examples) |
|---|---|
| Database, SQL, migrations, RLS/storage, seeds | `sql/`, `supabase/`, `scripts/*seed*`, `src/types/database.types.ts` |
| Auth, session, CSRF, roles, secrets | `src/proxy.ts`, `src/lib/supabase/`, `src/app/(auth)/`, `src/lib/api-mutation-guard.ts`, `src/lib/api-validation.ts`, `.env.example` |
| `src/rules/` math, rules-versioning, publish guard | `src/rules/` (math/versioning logic), `data/core-rules/`, `src/app/(main)/admin/core-rules/` |
| Admin tools that write or delete data | `src/app/(main)/admin/`, `src/app/api/admin/` |
| Deploy, hosting, security/CI gates, billing | `.github/workflows/`, `next.config.ts`, `vercel.json`, `AGENTS.md`, `package.json` (dependency/billing changes) |
| Anything sent outside the team | email, messages, posts, billing |

- **Standard-risk:** pure refactors/shims (zero behavior change), tests, docs (outside `AGENTS.md`/critic-enforcement), and non-prod `scripts/` — the **Critic merges** these after green CI and **Realms Independent Critic** success on the head.
- **Also high-risk:** any change to how player data is saved even if no row matches; pin versions in CI/tooling (never `latest`); do not weaken checks or critic-enforcement prose without justification.

**Kadin** merges high-risk PRs: database schema/migrations/RLS or storage policies, auth/secrets, `src/rules` math or rules-versioning/publish guard, saved player data or data migrations, deploy/hosting/security CI gate config, third-party billing/dependencies, or `AGENTS.md`/critic-enforcement changes.

## 5. Security, Database & Machine Checks
- **Isolation:** Local dev and CI use local Supabase, built from `supabase/migrations/`; `supabase/seed.sql` adds synthetic `@example.test` QA fixtures only and refuses non-fixture `auth.users` emails. Reset via `npm run db:local:reset` (loopback `DB_URL` guard). Vercel previews use the separate RealmsRPG-Preview Supabase project, not a local seeded database. Never point a non-production environment at production, and never test against production. Never commit secrets.
- **Live data migrations:** Cutover and destructive reshapes require Kadin's OK, SQL in PR, fresh restore-tested Postgres 17 `pg_dump` (SHA-256), rehearsal on sanitised copy, and one announced pause. Additive expand migrations require only a restore-tested backup and Kadin's OK.
- **Production DB safety:** Reads on production are SELECT-only. Any production DB change (schema, codex, `core_rules`, official data) needs Kadin's explicit OK, the SQL in the PR, and a fresh restore-tested Postgres 17 `pg_dump` taken right before applying.
- **Machine checks (required in CI today):** `typecheck`; `npm test` (unit suite); inventory CAS pgTAP; production dependency audit (`npm run audit:production`); agent-doc link validation; barrel inventory and shared/ui allowlist checks; SQL grant checks on changed files and full `sql/` tree; `lint` and token contrast; production `next build`; Playwright visual regression, accessibility, and shell-creators audits; CodeQL; full local `supabase db reset` with catalog parity, migration replay pgTAP, and storage.objects deny/allow pgTAP. Current required checks are the ones GitHub marks required on the PR.
- **Target CI gates (not all run yet):** pgTAP allow/deny on all tables and RPCs, signed-in E2E when fake accounts exist, automated JSONB gameplay-column / hard-coded-rule-value / per-area `PATCH` counts, and other gates tracked in the Unified Master Scope Project.

## 6. Model Guidance & Post-Launch Incidents
- **Models (tool-agnostic):** High-reasoning models (fast off) for investigation, planning, migrations, and Critic reviews; faster models only for fully spelled-out plans.
- **Incidents:** (1) Confirm impact using Sentry issues (including handled API 5xxs), uptime checks (once M7 `1dfe8wf68ff` ships), and Vercel runtime-errors (`getRuntimeErrors`); Vercel Hobby runtime logs retain only ~30–60 min and have no log drains. Also watch save-failure spikes. → (2) Vercel Instant Rollback or withdraw the faulty RELEASED rules version, stopping new adoptions (no destructive DB restore without Kadin's OK) → (3) Report plainly to Kadin → (4) Fix forward or revert via PR + regression test → (5) Log root cause in ClickUp.

## 7. ClickUp statuses, order of work, done and testing
- **Order of work:** Sequence per **Unified Master Scope Project**; ClickUp is the queue.
- **Statuses:** Reported (where it was seen + evidence) → Root cause / Plan (the <60-line plan comment) → Plan approved (Critic; plus Kadin only for player-visible, rule or value changes) → In progress (coding agent) → In review (Critic) → Testing (merged; QA, or the bot that found a prod failure, moves it on; no QA needed → Complete) → Complete (QA sign-off). Cancelled: blocked, already fixed, superseded or duplicate, with a note saying why.
- **ClickUp writes:** Coding agents never edit ClickUp descriptions. Web Manager writes the approved plan into the description only after saving a backup snapshot.
- **Definition of done:** the plan's done-when is met (or the gap is on the task); labelled REAL FIX or PATCH; for a fix, the test failed on `master` and passes after; required CI green and **Realms Independent Critic** success on the final head; replaced code deleted; stale docs updated in the same PR; **ClickUp task status updated on every PR merge** (moved to `Testing`, or `Complete` when no QA is needed).
- **How to test:** before every push run `npm run typecheck` and `npm run tasks:validate`; run the regression test for your change (`npx vitest run path/to/file.test.ts`); for layout changes run `npm run verify:responsive`. CI is the gate: typecheck, lint (with ratchets), unit suite, dependency audit, doc/SQL checks, production build, visual/a11y Playwright.
- **Cursor model picks (guidance, not a gate; other tools follow §6):** [`src/docs/ai/CURSOR_MODEL_PICKS.md`](src/docs/ai/CURSOR_MODEL_PICKS.md).