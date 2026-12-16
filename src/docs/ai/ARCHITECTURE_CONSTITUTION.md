# Engineering standards (Architecture Constitution)

The single engineering checklist. The writer checks it before opening a PR, the reviewer grades against it, and QA uses it. Workflow, approvals and risk by path live in root `AGENTS.md`; this file does not repeat them.

## Roles

| Role | When | Constraint |
|------|------|------------|
| **Implementer** (default) | Almost all tasks | Extend existing patterns only. |
| **Architect** (rare) | New shared component (`src/components/patterns/`, `src/components/ui/`), zustand store, API contract, migration strategy, or a second way to do something | Needs an ADR in `src/docs/ai/ADR/` and Kadin's product OK when [Plan approved](../../../AGENTS.md#4-pipeline-clickup--pr--merge) requires it. Prefer deleting the parallel system over documenting it. |

## Checklist

Each item says what to search and what a failure looks like. The reviewer reports every item as pass, fail or n/a, with `file:line` for each fail.

1. **Rule values have one source.** Search `src/lib/game`, `src/components` and `src/app/api` for the same numbers or formulas. Fail: a rule number typed into code; a hardcoded fallback for a `core_rules` or codex value; an optional `rules` argument that silently defaults; code ignoring the database value because the database "looked wrong" (report it instead).
2. **No forks or duplicates.** Search the barrels and `src/lib/` and open the file. Fail: a new parallel helper, duplicated math, "copied from X" logic, or copying from a `DEFERRED.md` area. A limit, error string or name/table list used in more than one place is one export; a second literal is a fail. A codex part or property shape is declared once in `src/types/codex.ts`; other modules use `CodexPowerPart`, `CodexTechniquePart`, `CodexPart` or `CodexItemProperty`, or `Pick` / `Omit` / `Partial` of them; a second declaration is a fail.
3. **Security is on the server.** For every UI gate, find the server or RLS check. Fail: a permission enforced only in the UI; a route without auth; service-role use from a user path; a route reading query, params or JSON without `validateQuery` / `validateRouteParams` / `validateJson` (`@/lib/api-validation`).
4. **One role model.** Search for the existing role and permission helpers. Fail: an ad-hoc `role === ...` check or a new role list.
5. **Tests prove behavior.** Fail: a bug fix whose test does not fail on `master` for the stated reason and pass after (`AGENTS.md`, Investigation + plan step and In review); a save test that does not go through the real hook or route against the canonical `sql/` rules, or against a mock that enforces the same checks as production (for example CAS fields); a test that pins a known bug with no ruling or ticket cited; a test that reads source files as text; a repro that fails only because a symbol or migration is missing (not the bug behavior); a database test that uses hand-copied SQL instead of the **canonical** `sql/` (or migration) file the PR ships; a collection or ordered-list write change without tests for add, edit, remove, reorder, and at least one mixed scenario (unless the PR says why not).
6. **Known bugs stay visible.** Fail: skipping or weakening a test, broadening an assertion, catching and ignoring, or adding a fallback so CI goes green while the bug remains. A visible, ticketed failing test is acceptable. Fail: unpinned `latest` (or floating) CI tool versions in `.github/`; ratchet/baseline bumps or ignored paths to get green without justification in PR **Risk by path**.
7. **Errors are not swallowed.** Every `catch` around a write surfaces or rethrows. Fail: an empty catch, `console.log` only, or a silent default. Client: `apiFetch` throws; check Supabase `{ error }`.
8. **Comments are not narration.** Fail: new task-id comments, "keep in sync", a TODO (debt goes to a ClickUp task — `AGENTS.md` standing rules), or comments claiming more than the code does. Delete dead code; do not comment it out.
9. **Legality is advisory.** Fail: hard-blocking "illegal" or homebrew characters. Expected: warnings, visible overrides, temporary modifiers. A missing written rule is a hold, not a guess.
10. **Database safety.** Fail: any production write, migration, seed or reset without the approvals in `AGENTS.md`; SQL with `DROP`, force-delete or "verify" writes; a new `public` table without RLS, policies and GRANT in the same file; a schema, RPC, or API contract change without the **rollout matrix** in `AGENTS.md` (In review); any listed rollout state that can report success while dropping a write.
11. **Docs are current.** Compare doc sentences to the code this PR changes. Fail: a line that still describes the old behavior. Naming that line and then marking pass, or calling it a note, is still a fail. Also fail a doc that claims "done/fixed" when the PR does not prove it.
12. **Scope.** One task. Fail: unrelated edits, or reverting a fix already on `master`.
13. **Honest label.** Fail: the PR says REAL FIX but the root cause is still there, or the PR body has no run notes (`AGENTS.md`, In progress).
14. **UI standards** (when `.tsx` changes). Semantic tokens (prefer `*-fg`), no raw palette (`realms/no-raw-color`); WCAG 2.2 AA (labels, headings, modal titles, target size, focus not obscured); `fullScreenOnMobile` on large modals; tiered touch targets and the six-width contracts in `src/docs/MOBILE_UX.md` (`npm run verify:responsive`).
15. **Shared UI and barrels.** New files in `src/components/patterns/` or `src/components/ui/` are on `scripts/shared-ui-allowlist.json` with an ADR (`npm run tasks:validate-shared-ui`). Export changes regenerate `src/docs/ai/FEATURE_INDEX_BARRELS.generated.md` (`npm run tasks:generate-index`).

## Architecture rules

- **Lib layers.** `src/lib/game` and `src/lib/calculators` are neutral domain math and import nothing from `src/lib/library` or `src/lib/guided-creator`. UI and creator layers import downward (ADR-0010).
- **Parsers** live in `src/lib/game/`. No admin-local forks.
- **Uploads.** Client multipart goes through `apiUpload` from `@/lib/api-client`, never raw `fetch` to `/api/upload/*` (eslint `realms/no-raw-upload-fetch`).
- **SQL.** Lives in `sql/`; table narrative in `src/docs/SUPABASE_SCHEMA.md`; apply and baseline process in `sql/README.md`.

### API error responses

Route Handlers return `{ error: string }` on failure (4xx/5xx). Log raw Supabase, Postgres or storage errors server-side via `logApiError` / `apiErrorResponse` (`@/lib/api-error`); never expose `.message`, `.details` or stack traces to clients in production. Optional `hint` / `debug` fields only with `?debug=1` (admin or non-production) or `NODE_ENV=development`. Success payloads vary by route; errors do not.

## Anti-debt

- Prefer **deleting** the weaker of two parallel systems.
- Prefer **extending** existing shared UI, hooks and lib over new parallel helpers, modals or parsers.
- Delete clutter. Prefer a **net-negative diff** on bug-fix and refine work when the audit or task allows (not mandatory on every PR; **reject AI bloat** that pads a small fix).
- When consolidating, ship a first slice plus precise follow-up tasks, not aspirational prose.

## Reviewer verdict format

`/audit` (`.cursor/commands/audit.md`) is the Critic that fills this block. `/remediate` (`.cursor/commands/remediate.md`) is the writer pass after **REQUEST CHANGES**. Who reviews, how deep, and the two-strike pause and Critic decision: `AGENTS.md` (In review). Do not copy the checklist into the command.

```
## Critic verdict: APPROVE | REQUEST CHANGES | HOLD FOR HUMAN
Round: plan | 1 | 2
Critic: <agent/model — separate session from writer>
Head SHA: <full commit sha this verdict covers>
Risk: high-risk | standard (paths)
Label check: REAL FIX | PATCH — agrees with the writer? (why)
Repro test: ran <command> — fails on master / passes after — behavioral cause confirmed? (not missing symbol)
SQL on live prod (read-only): grants, SECURITY DEFINER, search_path? (n/a if no SQL)
SQL tests: canonical `sql/` files? (not hand-copied DDL in test)
Rollout matrix: present and each state save-or-fail-loudly? (n/a if no DB/API contract change)
Task / problem / root cause / best practice vs patch: one line each
Checklist: high-risk only, items 1–15 pass/fail/n.a., one line each, file:line for each fail. Standard review: n/a. Minimum is the four verdicts, plus a test that fails on master for any fix, plus the live read-only grants/SECURITY DEFINER/search_path checks for any SQL touched (AGENTS.md, In review).
Required changes: (REQUEST CHANGES only)
Question for human: (HOLD only, one clear decision for Kadin — product what)
```

- **APPROVE:** all items pass or n/a, repro **run by the Critic**, independent session, **Head SHA** matches PR head, not an unaccepted PATCH, high-risk label and rollout satisfied when required. High risk alone is **not** HOLD. Post **`Realms Independent Critic`** via the **Realms Critic GitHub App** on that SHA.
- **REQUEST CHANGES:** a checklist miss the writer can fix. The writer does not post the GitHub check. Failed plan reviews and failed PR reviews count together, and the count does not reset across the two-strike pause. After the second failed review on the same task, work pauses until the Critic decides on the task: back to planning (root not found) or keep iterating (correct root, fixes left). On each failure after a warning, the Critic warns Kadin again. No more coding until the Critic's answer is on the task, and the task must not loop silently (`AGENTS.md`, In review).
- **HOLD FOR HUMAN:** missing or conflicting rule, product decision, PATCH veto, writer session, stale SHA, missing plan, missing rollout matrix. A `high-risk` label that does not match the diff is an App check **failure**, not HOLD (`AGENTS.md`, In review).
- **PATCH veto:** cannot APPROVE. A PATCH merges only if Kadin accepts it in his own PR comment (`AGENTS.md`, In review).

The critic never merges, pushes, changes GitHub settings, or writes to Drive or the database. On ClickUp the critic posts verdict comments and changes status only when `AGENTS.md` assigns that move to the critic session; coding agents follow `AGENTS.md` [ClickUp writes](../../../AGENTS.md#7-clickup-statuses-order-of-work-done-and-testing) (no task description edits by coding agents unless Kadin specifically asks for that edit on ClickUp — an edit he did not ask for fails review). Green CI is not proof. The GitHub critic check is not proof without the critic having run the tests locally.

### For Kadin (plain language)

Mandatory when Kadin must decide something, and on every high-risk PR:

```
### For Kadin (plain language)
- What it does: (1–2 sentences, no jargon)
- Why: (the problem, who sees it)
- REAL FIX or PATCH: (and what a patch leaves behind)
- What could go wrong: (worst realistic case, how we'd notice)
- How to undo it: (revert / restore backup / flip setting)
- What I need from you: (the one product decision, or "nothing")
```
