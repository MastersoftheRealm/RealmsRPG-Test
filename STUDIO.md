# Realms UI Studio (`studio/ui` branch)

Kadin waivers on ClickUp task [Realms UI Studio setup](https://app.clickup.com/t/1dfe8wf5pju): comment `1600280000046490` (*waive normal rules for this branch as needed - kadin*) and comment `1600280000046513` (inside studio mode, AI may make **style decisions** for A/B experiments). Charter 7 (no AI visual/style choices) is waived **on this branch only** for studio variants built from existing tokens and components. Charter 8 (game rules/values) is not waived.

This branch is **never merged**, **never opened as a PR**, and **never used as a PR base**. Real PRs start from current `master` without the `page.tsx` studio hook-in.

## Six steps (Kadin)

1. Open the studio worktree folder in Cursor (Web Manager creates `C:\rs-studio` once; see worktree steps below).
2. Ask the agent **start the studio** (it runs `npm run dev -- -p 3001`).
3. Open **http://localhost:3001/dev/studio/creature-creator** in the Agents Window browser (**localhost**, not `127.0.0.1`).
4. Annotate one harmless note, **Batch edits OFF**, press Enter, confirm it appears in the agent chat.
5. Click **Current / A / B** for the summary and stat-block links in the studio toolbar.
6. Click **Reset sample (STUDIO)** to restore the sample creature (distinct from the creator toolbar **Reset**, which clears the form to blank).

## Worktree (Web Manager, one time)

```text
git config core.autocrlf false
git config core.longpaths true
git fetch origin cursor/studio-ui-pju
git worktree add C:\rs-studio origin/cursor/studio-ui-pju
cd C:\rs-studio
npm ci
npm run dev -- -p 3001
```

Expect `Local: http://localhost:3001`. `npm ci` runs `prepare` / Husky and sets `core.hooksPath` for this repo clone (shared git config). Studio commits run lint-staged via pre-commit.

## What is fake

Toolbar lists: **Fake: data, rules numbers (fallback constants), save (in-memory)**. After Save, **STUDIO: nothing was saved** appears.

- **Summary** (`?v=`): A/B may stay literal placeholder lines (demo switch only).
- **Stat block** (`?sbv=`): `current` is the real library `CreatureStatBlock`. A/B are studio-only alternate layouts in `src/studio/` (labeled **STUDIO VARIANT A** / **B**). Pick a winner with Kadin, then open a normal task + PR from `master` — do not merge this branch.

## Production hook-in

The only production file change is `src/app/(main)/creature-creator/page.tsx`: `StudioSummarySlot` wraps `CreatorSummaryPanel`. For `?v` absent or `current`, the wrapper is identity (`<>{children}</>`). **Do not merge this branch**; drop the wrapper on real PRs.

## Preview chrome

The studio route is under `src/app/dev/studio` and **does not** wrap `MainAppChrome` (no site header/footer). Sticky offsets may differ from production.

## Isolation

Client reads/writes go through `studio-fetch.ts` (fixtures + in-memory save). No Supabase env on studio runs (`REALMS_DISABLE_PUBLIC_SUPABASE=1` builds).

## Cursor hooks

`.cursor/hooks.json` runs `node .cursor/hooks/studio-guard.mjs` — a **speed bump**, not a security boundary. Server keys in Cursor may differ; trial: ask the agent to push this branch or create a ClickUp task — expect refusal citing this doc and the waiver.

## Commands (local verification)

```bash
npm run typecheck
npm run lint
REALMS_DISABLE_PUBLIC_SUPABASE=1 npm run build
npx vitest run src/studio/studio-fetch.test.ts
npx playwright test -c playwright.studio.config.ts
```