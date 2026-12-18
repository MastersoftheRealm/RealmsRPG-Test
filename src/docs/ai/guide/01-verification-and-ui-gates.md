> Back: [`AGENT_GUIDE.md`](../AGENT_GUIDE.md) · Core: [`ARCHITECTURE_CONSTITUTION.md`](../ARCHITECTURE_CONSTITUTION.md)

# Verification & UI Gates

## Verification

Status moves, Complete, and a failure on prod: root `AGENTS.md` (AI Dev Pipeline). Locally, run the repro test. CI runs the suite and the build. Add a `BUILD_VALIDATION.md` row only when that suite does not already cover the check. Do not update `ACTIVE_TASKS.md` or append `AI_CHANGELOG.md`.

Blocked work, work already fixed on master, a duplicate, superseded work, or a stop with no PR goes to Cancelled with the required note in `AGENTS.md`. The coding agent does not invent a split of a vague task.

Do **not** write cramped multi-check smoke paragraphs. Split "pick archetype AND check skills AND check feats" into separate tests under one **DEV-V-###** category.

Automated-only tasks (`npm run build`, lint) do not need build validation unless behavior is hard to verify in CI.

## Design-system safety net (UI verification)

For **any UI / token / theme change**, use the automated net (TASK-383). Live constraint: `.cursor/rules/realms-unification.mdc`. The net replaces manual visual QA with deterministic checks.

- **Visual State Exploration Audit (VSEA):** Static screenshots only capture default page views. Before refactoring a page or component, explore **all meaningful interactive states** (modals open, tabs selected, expanded sections, errors, loading, empty, hover/focus) and record findings on the ClickUp task or in PR notes.
- **Run it:** `npm run verify` (now **builds first**, then contrast + lint + visual + a11y). The `verify` and `verify:visual:update` scripts all run `npm run build` themselves. The bare `verify:visual` / `verify:a11y` do **not** build — only use them standalone right after a build.
- **Styleguide:** `/dev/styleguide` is the canonical, auth-free gallery of every primitive + token in both themes. When adding/changing a primitive or token, render it here and confirm it looks intentional in light **and** dark. It is captured in the screenshot suite.
- **Contrast** (`scripts/check-contrast.mjs`): resolves every semantic fg/bg token pair (following `var()` indirection) in **both** themes vs WCAG AA. There is no baseline file: any failing pair fails the check, and `--update-baseline` is rejected. To add a token pairing, edit the `PAIRS` array.
- **Visual regression** (`tests/visual/screenshots.pw.ts`): full-page baselines across mobile/tablet/desktop x light/dark for deterministic routes. After an **intentional** change, re-baseline with `npm run verify:visual:update`, **view the regenerated PNG(s)** (and any `*-diff.png`) to confirm the change is what you intended, then commit. **Committed baselines are Linux-only** (`*-linux.png`). `npm run lint` rejects `*-win32.png` / `*-darwin.png`. Update from **Linux CI artifacts** or an `ubuntu-latest` runner — `--update-snapshots` on Windows or macOS creates OS-specific files that must not be committed.
- **Accessibility** (`tests/visual/a11y.pw.ts`): axe-core scan. There is no baseline file, so any axe violation fails. Fix the violation.
- **No raw colors:** ESLint `realms/no-raw-color` (hard error) bans raw Tailwind palette / bare white-black / arbitrary hex in class strings. Use semantic tokens (`bg-surface`, `text-text-primary`, `bg-primary-600`, …). Exemptions: `(auth)/`, `components/auth/`, `components/ui/` primitives. Exemptions were narrowed in 2026-08: the blanket `components/ui/**` waiver had been disabling the rule for 121 files that did not need it, and is now scoped to the three that use black/white alpha scrims (`chip.tsx`, `modal.tsx`, `spinner.tsx`). The empty `RAW_COLOR_BACKLOG` rule and its audit script were deleted.
- **CI:** `.github/workflows/ui-verify.yml` runs contrast, lint (`--max-warnings 0`), build, visual screenshots and the a11y scan, and the **shell-creators chrome audit** (`npx playwright test --project=shell-creators-audit` — 8 tests, ~1–2 min on Linux after build); ui-verify also runs the guided feat-cards height audit (`--project=feat-cards-audit`). All Playwright suites share root `playwright.config.ts` **projects**; bare `npx playwright test` runs only the `chromium` project (screenshots + a11y). Audits and auth need `--project=<name>` (see `npm run verify:*` scripts). **Authenticated visual + a11y (DEV-003)** is a separate `auth-e2e` job: it runs only when GitHub Actions secrets `E2E_TEST_EMAIL` and `E2E_TEST_PASSWORD` are set; otherwise GitHub reports that job **skipped** (not run — never a silent green step). `npm run lint` enforces the layout via `scripts/check-no-e2e-silent-waiver.mjs`. `.github/workflows/ai-task-verifier.yml` runs **`npm run typecheck`**, full vitest, and task/doc validators. **Pre-commit:** husky + lint-staged (eslint `--max-warnings 0`, then `prettier --write` on JS/TS/CSS/JSON — TASK-657 / TASK-772). `.prettierignore` skips markdown, SQL dumps, lockfile, snapshots, and `data/`. Manual/optional audits: `verify:loadout-audit`, `verify:site-copy-audit`, `verify:chip-unification`, etc. Coverage remains strongest in `src/lib`; do not assume broad UI/hooks/stores/services vitest without checking CI and targeted tests.

### Token architecture (Phase 0+)
- **Status and archetype text tokens:** `src/docs/ACCESSIBILITY.md` and `src/docs/DESIGN_SYSTEM.md`. Attached checklist: `.cursor/rules/realms-accessibility.mdc`.
- **Every** semantic token now has an explicit dark value. When you add a token to `@theme`, also add its `.dark` override (or it will silently render its light value in dark mode — the original dark-mode bug class).

### Hard-won gotchas (don't relearn these the hard way)
- **Always build before visual/a11y.** These serve the production build (`npm run start` on `.next`). A stale `.next` = false pass/fail. The canonical scripts now build for you; if you invoke Playwright directly, build first.
- **Never reuse a stray server.** `playwright.config.ts` sets `reuseExistingServer: false` so the suite always serves the build under test. Tell-tale of an unstyled/stale render: links show Chrome's default dark-mode color **`#9e9eff` on white** and `body` background is transparent — that means app CSS isn't applied (wrong/old server), not a real failure.
- **Fonts are self-hosted via `next/font`** (incl. `Nova Flat` → `--font-nova-flat` → `--font-display`). Do **not** reintroduce a runtime Google-Fonts `<link>` with `display=swap`; the fallback→web-font swap reflows layout and makes screenshot baselines flaky.
- **Verify your verifier.** The contrast script once matched the `@custom-variant dark (…)` line instead of the real `.dark { }` rule and silently compared dark≈light. If a check reports identical results across themes, suspect the check before trusting it.
