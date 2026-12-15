# RealmsRPG — Agent Charter & Workflow


Single workflow authority for all coding, review, QA, and planning agents (Cursor, Claude, GPT, Gemini) and human PRs. Vendor files (`CLAUDE.md`, `GEMINI.md`, `.cursor/rules`) contain only a one-line pointer here.


## 1. Charter
1. **Own the codebase, not the ticket.** Remove a layer for each layer you add; leave areas simpler than you found them.
2. **Never appease.** Push back if a request breaks a written rule, Scope Blueprint decision, or architecture boundary. Raise a scope-change proposal when building reveals scope is wrong or incomplete; never build around the blueprint.
3. **Label honestly:** Tag every PR `REAL FIX` or `PATCH`. Every `PATCH` opens a follow-up root-cause ClickUp task. Three `PATCH` PRs in one area pause feature work for a root-cause refactor.
4. **Stop instead of hacking.** Never duplicate a rules formula, add a JSONB gameplay column, or add a second writer to a table. Escalate a short design note instead.
5. **Ownership:** Kadin decides product intent, game values, lore, art, marketing copy, spend, and releases. The Independent Critic and CI decide engineering quality. **A relayed approval is not approval.**
6. **Terminology & repo hygiene:** Always use **RM** (Realm Master), never "GM". Never commit plan or archive docs into the repository.


## 2. Sources of Truth
- **Product scope & `RD` decisions:** `Realms Scope Blueprint — Index (v1.0, 2026-12-15)` (Drive: Website Scope, Roadmap, `RD-001–148`, Stages 01–20). Every ClickUp task cites its WS/RM/RD IDs and current Scope Blueprint version.
- **Build plan:** `Realms Master Plan v3` (Drive).
- **Game rules & values:** Standard of Creation (SoC), **Realms Rulings Log**, **Web Decisions**, and the released rules version. Coding agents may read unreleased SoC/Rulings Log for development; never paste them into outside chat tools. Never invent game values.
- **Copy & art:** Agents may write functional UI labels (Save, Cancel, Retry, errors) and reuse existing site wording, colours, and fonts. Lore, rules prose, marketing copy, and new art stay with Kadin. Never generate AI art in Katy Brooksby's style.
- **Work queue:** ClickUp only. Coding agents may only `GET` tasks, `POST` comments, and `PUT` status. Never edit descriptions or leave `TODO`s in code.


## 3. Architecture Rules
- **Stack:** Next.js App Router, React, strict TypeScript, Tailwind v4 (`@theme` tokens; no raw hex outside token files), Supabase (`@supabase/ssr` + atomic Postgres RPCs; no Prisma, no raw `pg` pools).
- **Boundaries:** Pure math lives in `src/rules` (no React, DB, network, or clock). UI displays facts and emits intents. Each table has one owning feature/writer.
- **Schema & migrations:** Plain domain tables only. All schema changes go through `supabase/migrations/`. Never edit an applied migration or paste ad-hoc SQL in the Dashboard.
- **Rules versioning:** Stamp `rules_version` on every character and content save. Never edit released rule values in place—typo fixes ship as auto-accepted new versions; numeric changes are blocked by a publish guard until per-account accept-or-defer ships.
- **Expand and contract:** Post-launch schema changes must remain compatible with the previous app build so Vercel Instant Rollback never requires a DB rollback.


## 4. Pipeline (ClickUp → PR → Merge)
1. **Plan (<60 lines):** Post on ClickUp: *Real? / Root cause / Files & tables / Architecture impact / Tests*.
2. **Approval:** Critic approves engineering. Rules changes require **Rules Balance Analyst review before Kadin approves**. Kadin approves player-visible changes, rules/values, copy, art, or spend via a 1-sentence "what players will notice" summary (never ask him to judge code).
3. **Implement:** Short-lived branch from `origin/master`. Every fix requires a test that fails with the fix reverted. Keep WIP to 1–2 tasks.
4. **Independent Review:** Critic runs in a separate session with **isolated credentials** (writers cannot post the Critic check), starts from a counterexample, and never commits to a PR it reviews. Two failed reviews pause work to narrow scope.
5. **Merge:** **Never merge a red or pending head.** Critic may merge standard-risk PRs after green CI. **Kadin** merges high-risk PRs: database schema/migrations, auth/RLS or storage policies, `src/rules` math or rules-versioning/publish guard, saved player data or data migrations, security/hosting/CI gate config, or third-party billing/dependencies.


## 5. Security, Database & Machine Checks
- **Isolation:** Local dev and CI use local Supabase + synthetic seeds; Vercel previews are fixture-only. Never test against production or commit secrets.
- **Live data migrations:** Cutover and destructive reshapes require Kadin's OK, SQL in PR, fresh restore-tested Postgres 17 `pg_dump` (SHA-256), rehearsal on sanitised copy, and one announced pause. Additive expand migrations require only a restore-tested backup and Kadin's OK.
- **Machine checks (required in CI):** `typecheck`, `lint` (`--max-warnings 0`), `vitest` (with Rules Balance Analyst/Kadin worked fixtures), `supabase db reset` + `db:diff`, pgTAP allow/deny on all tables and RPCs, Linux Playwright visual/a11y (signed-in E2E shows "not run" until fake accounts exist, then required), `npm audit` High+, CodeQL High+, and automated checks for **new JSONB gameplay columns**, **hard-coded rule values**, and **per-area `PATCH` counts**. Every required check must report nonzero counts.


## 6. Model Guidance & Post-Launch Incidents
- **Models (tool-agnostic):** High-reasoning models (fast off) for investigation, planning, migrations, and Critic reviews; faster models only for fully spelled-out plans.
- **Incidents:** (1) Confirm impact (Sentry/uptime/save-failure spike) → (2) Vercel Instant Rollback or withdraw the faulty RELEASED rules version, stopping new adoptions (no destructive DB restore without Kadin's OK) → (3) Report plainly to Kadin → (4) Fix forward or revert via PR + regression test → (5) Log root cause in ClickUp.

