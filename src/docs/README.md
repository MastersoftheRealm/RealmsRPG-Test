# RealmsRPG Docs

**Stack:** Next.js, React, Tailwind, Supabase (PostgreSQL, Auth, Storage), Vercel. No Prisma.

## Product & UX (start here for the "why")

- **[`REALMS_PRODUCT_OVERVIEW.md`](./REALMS_PRODUCT_OVERVIEW.md)** — Product Experience Redesign (Landing → Character Completion): the canonical vision for what Realms is, the UX philosophy, the three-layer interaction model, and the desired landing-to-character-complete flow. Read this before UX, onboarding, or creator work.
- [`human/USER_EXPERIENCE_GOALS.md`](./human/USER_EXPERIENCE_GOALS.md) — the shipped-UX checklist (terminology, guest gating, retention) that tracks what is implemented today.

## For New Developers

Start here: **[human/ENGINEERING_ONBOARDING.md](./human/ENGINEERING_ONBOARDING.md)** — architecture, directory map, data layer, state/persistence, gotchas, and a safe-edit ramp path.

## For AI Agents (Cursor)

**Start at root [`AGENTS.md`](../../AGENTS.md)** — charter, workflow and sources of truth.

Then, as needed:

| Topic | Doc |
|-------|-----|
| Component locations, patterns | [`ai/AGENT_GUIDE.md`](./ai/AGENT_GUIDE.md) |
| Shared barrel export names | [`ai/FEATURE_INDEX_BARRELS.generated.md`](./ai/FEATURE_INDEX_BARRELS.generated.md). Not an existence map. Existence stays the root [`AGENTS.md`](../../AGENTS.md) sources row. |
| Work queue & task history | **ClickUp** (repo task-queue archives removed; see git history) |
| DB tables / columns | [`SUPABASE_SCHEMA.md`](./SUPABASE_SCHEMA.md) |
| Game rules, formulas, caps | [`GAME_RULES.md`](./GAME_RULES.md) for terms. Live values and which source wins: root [`AGENTS.md`](../../AGENTS.md) |
| Data flow, enrichment | [`ARCHITECTURE.md`](./ARCHITECTURE.md) |
| Codex/library caching | [`DATA_HANDLING.md`](./DATA_HANDLING.md) |
| Design tokens, components | [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) |
| Accessibility | [`ACCESSIBILITY.md`](./ACCESSIBILITY.md) |
| Mobile patterns | [`MOBILE_UX.md`](./MOBILE_UX.md) |
| Deploy / secrets | [`DEPLOYMENT_AND_SECRETS_SUPABASE.md`](./DEPLOYMENT_AND_SECRETS_SUPABASE.md) |
| DB ops runbook | [`DATABASE_CONSISTENCY_CHECKLIST.md`](./DATABASE_CONSISTENCY_CHECKLIST.md) |
| Edge / CDN performance | [`PERFORMANCE_AND_EDGE.md`](./PERFORMANCE_AND_EDGE.md) |
| Owner feedback | ClickUp (historical `ALL_FEEDBACK_CLEAN.md` removed from repo) |

**Human deep-dives:** [`human/README.md`](./human/README.md) — onboarding, UI catalog, admin setup, codex fields, UX goals.

Root `.cursor/rules/` hold two always-applied pointers (`realms-core.mdc`, `realms-tasks.mdc`) to root `AGENTS.md`, plus path-scoped UI and data rules.
