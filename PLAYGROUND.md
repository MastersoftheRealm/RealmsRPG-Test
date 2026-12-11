# Kadin’s playground (`cursor/kadins-playground`)

Experimental branch for **how the site looks and feels** in the real app — not the isolated UI Studio (`cursor/studio-ui-pju` / `STUDIO.md`). No ClickUp task, no AI Dev Pipeline, no Critic gate on this branch. Treat it as a **goal sketch**: solid diffs here can inform later work on `master`, even if `master` implements the same goals differently.

## Intent

- Change production routes and shared UI where it helps you see “right look / right work.”
- Move fast; order and process do not matter.
- Keep changes **well-made** (readable, consistent with nearby code, no drive-by refactors).
- **No database work** — no `sql/`, no Supabase migrations/seeds, no `src/types/database.types.ts`, no admin codex data writes, no new rule values in `core_rules`.

## Not UI Studio

| | **Playground** (this branch) | **UI Studio** (`STUDIO.md`) |
|---|---|---|
| Where you edit | Real pages and components | Mostly `src/app/dev/studio` + tight allowlist |
| Data | Live/local app as usual | Fake fixtures, no Supabase on studio runs |
| Style experiments | In context of the full chrome | A/B variants with studio labels |

## Agent / Cursor behavior on this branch

Only `.cursor/rules/realms-playground.mdc` is **always on**. Root `AGENTS.md` pipeline rules (`realms-core`, `realms-tasks`) are **off** here.

Still avoid:

- Inventing game rules, formulas, or balance numbers (use DB-backed values; ask Kadin if unclear).
- Lore, flavor copy, item names, or net-new art/assets unless Kadin supplies them.
- Production database writes.

Helpful references when touching UI: `src/docs/DESIGN_SYSTEM.md`, `src/docs/MOBILE_UX.md`, `src/docs/ACCESSIBILITY.md`.

## Git

- **Do not merge** this branch into `master` as-is. Cherry-pick or re-implement on a normal task + PR when something is worth shipping.
- Push only when Kadin asks (optional backup / another machine).

## Quick local check (when you care)

```bash
npm run typecheck
npm run lint
```

Full CI is not required for every playground tweak.

## Session notes

- 10 Dec 2026 creature-creator pass: what held up, what looped, and the causes behind the repeated UI notes — `src/docs/ai/playground-session-2026-12-10.md`. That note is not a workflow authority.
