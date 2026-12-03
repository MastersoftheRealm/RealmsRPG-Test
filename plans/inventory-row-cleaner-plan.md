# Plan: #616 replacement — one inventory-row cleaner

**Status:** Plan only (replacement for failed PR #616 / #615).  
**Task:** [86e3juw0a](https://app.clickup.com/t/86e3juw0a) — library inventory + relational CAS  
**Supersedes implementation approach on:** branch `cursor/library-inventory-minimal-bce-86e3juw0a-92e7` (head `b1b20d706ff23918d7386ceecac726699e6976b3`), PR #616  
**Root cause (critic, two strikes):** Two inventory-row strippers — inline `cleanItem` in `src/lib/data-enrichment/clean-for-save.ts:419-445` and `leanInventoryItemForRelationalSave` in `src/lib/character/relational-lean-save.ts:45-69` (comment at `:45` says it mirrors `cleanForSave`). On `master`, lean-save keeps `cost` (`:66-67`); `cleanForSave` drops it. PR #616 patched only `cleanItem` and added `lib-` → `cost: 0` (`clean-for-save.ts:438-440`, `inventory-patch.ts:497-498`, `inventory-cas-mock-server.ts:73-74`) — a PATCH, not one cleaner.

**Keep from #616 (REAL FIX + tests):** **(B)** inventory cost / CAS 409 loop (`sheet-library-inventory-regression.hook.test.tsx` — stored cost 25, qty 3→4); **(E)** stale detail-cache after library save (`filterIdempotentInventoryPatchOps` + `use-characters.ts` replay; hook test “library add then first + … (E)”).

**Risk:** **HIGH** — character saves, inventory PATCH, React Query merge (`AGENTS.md` Risk by path: saving data). Label `high-risk`. No SQL / Supabase / env changes in scope.

---

## Plain English (players)

Library add and quantity edits on the character sheet should save without repeat 409s. Custom item costs (e.g. potions with a stored gold value) must match what Postgres CAS compares (`cost_snapshot`, numeric or NULL — `sql/schema/0000_baseline_2026-12-01.sql:2550-2560`). After a library add, the open sheet must see the new row before the next edit (no stale React Query equipment).

---

## 1) Grep inventory (run on `master` and on `#616` branch)

```bash
cd <repo>
git fetch origin master cursor/library-inventory-minimal-bce-86e3juw0a-92e7

# Row strippers / lean equipment (production)
rg -n 'cleanItem|leanInventoryItemForRelationalSave' src --glob '!**/*.test.*'

# CAS compare / patch pipeline (production)
rg -n 'inventoryRowCasSnapshot|leanRowForPatchOp|normalizeInventoryRowForRelational|normalizeEquipmentForInventoryRelational|buildInventoryPatch|applyInventoryPatchToEquipment|mergeInventoryCreatedRows|rowsEqual' src --glob '!**/*.test.*'

# Cost on save path
rg -n 'cost' src/lib/data-enrichment/clean-for-save.ts src/lib/character/relational-lean-save.ts src/lib/character/inventory-patch.ts

# lib- id → cost 0 (delete targets — PR only)
git grep -n "startsWith('lib-')" origin/cursor/library-inventory-minimal-bce-86e3juw0a-92e7 -- '*.ts' '*.tsx'

# PR-only merge / mock helpers
git grep -n 'filterIdempotentInventoryPatchOps|inventoryCasExpectedMatchesRow|inventory-cas-mock-server|saveIsStale|TOP_LEVEL_CONFLICT_LABELS|listAutosaveConflictRemoteOverwrites' origin/cursor/library-inventory-minimal-bce-86e3juw0a-92e7 -- 'src/**/*.ts' 'src/**/*.tsx'
```

| Location | Role on `master` | On `#616` | Survivor / delete |
|----------|------------------|-----------|-------------------|
| `clean-for-save.ts:419-445` | Inline `cleanItem`; **no `cost`** | `cleanItem` + cost + `lib-`→0 (`:435-440`) | **Delete** inline; call shared cleaner |
| `relational-lean-save.ts:46-69` | `leanInventoryItemForRelationalSave` **with `cost`** | Duplicate of above (`:66-67`) | **Delete** function body; call shared cleaner |
| `inventory-patch.ts:164-177` | `inventoryRowCasSnapshot` — `cost` → number or **null** | Same | **Keep** (CAS contract) |
| `inventory-patch.ts:179-203` | `leanRowForPatchOp` — cost only if `hasOwnProperty` (`:198-200`) | Always sets `out.cost` (`:232-233`) → **null** when absent | **Keep** always-null CAS shape; document in test |
| `inventory-patch.ts:439-488` | `applyInventoryPatchToEquipment` | `null` equip → `{}` (`:476-478`); add-row cost/`lib-` branches (`:494-500`) | Keep **null→{}** for E; drop **`lib-`→0** only |
| `inventory-patch.ts` (PR) | — | `filterIdempotentInventoryPatchOps` (`:97-109`), exported `InventoryPatchBucket` (`:18`) | **Keep** filter; **un-export** bucket type if mock moves |
| `inventory-cas-mock-server.ts` (PR) | — | Full file under `src/lib/character/` | **Move** to test helpers; drop `lib-`→0 |
| `use-characters.ts:70-98` (`master`) vs `:83-117` (PR) | Merge created rows only | +`saveIsStale`, patch replay | **Keep** replay; fix stale guard (§6) |
| `dirty-patch.ts:289-317` (`master`) | `listEquipmentConflictRemoteOverwrites` (exported) | +`listAutosaveConflictRemoteOverwrites`, `TOP_LEVEL_CONFLICT_LABELS` (`:319-322`) | Keep autosave list; drop identity map (§7) |
| `use-character-sheet-page-data.ts:409-417` | Equipment-only overwrite list | `listAutosaveConflictRemoteOverwrites` + dirty keys | **Keep** autosave list; add hook toast test (§5) |

**ONE survivor:** new module `src/lib/character/inventory-row-clean.ts` exporting e.g. `leanInventoryRowForCharacterSave(item: unknown): Record<string, unknown> | null` — single allow-list for `id`, `inventoryRowId`, `type`, `name`, `equipped`, `quantity`, `description` (custom ids), and **`cost`** (finite number only; never invent 0 for `lib-`).

---

## 2) Shared cleaner + comment fix

- Add `inventory-row-clean.ts` per survivor above; unit tests co-located or in `relational-lean-save.test.ts` / `equipment-quantity.test.ts`.
- `clean-for-save.ts`: replace `:419-445` with `map(leanInventoryRowForCharacterSave)` on weapons/shields/armor/items (`:447-457`).
- `relational-lean-save.ts`: delete `:46-69`; import shared cleaner at `:154-168` call sites.
- Fix stale comment at `clean-for-save.ts:407-408`: still omit derived codex fields, but **relational rows keep `cost` when present** (matches `character_inventory.cost_snapshot` and read RPC `sql/characters-relational-read-rpc.sql:160+`). Delete “cost/etc derived on load” implication for persisted row snapshots.

---

## 3) Drop `lib-` → `cost: 0`

Remove branches at:

- `clean-for-save.ts:438-440` (PR)
- `inventory-patch.ts:497-498` (PR `applyInventoryPatchToEquipment` add op)
- `inventory-cas-mock-server.ts:73-74` (PR)

**Rule:** cost passes through as finite `number` or explicit `null` in patch ops and CAS snapshot (`inventory-patch.ts:175`, `:200`). Prod: **0 of 294** `character_inventory` rows use a `lib-` pattern id (critic read-only retest, Dec 2026); production code does not mint `lib-` row ids (`normalize-id`, library add paths use user/uuid ids).

---

## 4) Test harness + FEATURE_INDEX cleanup

- Move `src/lib/character/inventory-cas-mock-server.ts` → `src/test/helpers/inventory-cas-mock-server.ts` (or `src/lib/test-utils/` if that pattern exists — prefer **non-`src/lib` production tree**).
- Mock `add` op: set `row.cost` from `op.item.cost` (number or null) only — mirror SQL `cost_snapshot`, **not** 0 default (`sql/schema/0000_baseline_2026-12-01.sql:2560`).
- **Drop** exported `inventoryCasExpectedMatchesRow` (`inventory-patch.ts:110-116` PR) — use private `rowsEqual` / `inventoryRowCasSnapshot` inside `inventory-patch.ts:237-244`.
- **Drop** `export type InventoryPatchBucket` unless a production caller needs it; tests import via helper co-location or type-only import from patch module constants.
- Revert FEATURE_INDEX churn from #616: **do not** list mock server as production (`FEATURE_INDEX.md:1486` on PR); **do not** remove `ApiError` from unused-export allowlist (`:3268` on PR); **do not** export-list `listEquipmentConflictRemoteOverwrites` (`:3288` on PR) — keep it internal or test-only import.
- Regenerate index only if a real export changes (`npm run tasks:generate-index`).

---

## 5) Conflict toast (C1) — hook test

**Today:** `dirty-patch.test.ts:339-344` (PR) proves `listAutosaveConflictRemoteOverwrites` returns `'notes'`. **Missing:** hook path through `useCharacterSheetPageData` → `saveCharacterWithConflictRetry` → `formatInventoryConflictOverwriteToast` (`use-character-sheet-page-data.ts:482-483` on PR).

**Add:** `sheet-library-inventory-regression.hook.test.tsx` (or dedicated hook test file): simulate 409 on save with `mergeOnConflict` remote changing `notes`, local dirty `notes`; assert toast text contains **`notes`**. **Fail on `master`** (equipment-only overwrite list at `use-character-sheet-page-data.ts:412-417`). **Fail on revert** of `listAutosaveConflictRemoteOverwrites` wiring.

---

## 6) `use-characters.ts:88-90` — `saveIsStale`

PR:

```ts
const saveIsStale =
  prevUpdatedAt && result.updatedAt && String(prevUpdatedAt) > String(result.updatedAt);
```

String compare breaks when the same instant uses different ISO shapes (`characterTimestampsMatch` already handles `.000Z` vs `Z` — `dirty-patch.test.ts:49-52`).

**Recommend:** **Fix the guard** (do not drop): replaying `inventoryPatch` onto stale cache (E) depends on it.

```ts
const saveIsStale =
  prevUpdatedAt &&
  result.updatedAt &&
  !characterTimestampsMatch(prevUpdatedAt, result.updatedAt) &&
  Date.parse(result.updatedAt) < Date.parse(prevUpdatedAt);
```

Import `characterTimestampsMatch` from `dirty-patch.ts:22-31`. **Test:** extend `use-characters.library-save-merge.test.ts` (PR) — must **fail on `master`** (no guard); must **fail** if guard reverted to raw strings.

---

## 7) Non-blocking cleanup

| Item | Action |
|------|--------|
| `TOP_LEVEL_CONFLICT_LABELS` (`dirty-patch.ts:319-322` PR) | **Delete** map; use `key` directly in `listAutosaveConflictRemoteOverwrites` |
| `listEquipmentConflictRemoteOverwrites` export | **Stop exporting** if only used inside `dirty-patch.ts`; keep tests importing from module path or test via `listAutosaveConflictRemoteOverwrites` |
| `leanRowForPatchOp` always `cost: null` | **Document** in `inventory-patch.test.ts` — cost-less rows send null in patch ops (PR `:232-233`) |
| `applyInventoryPatchToEquipment` null equip → `{}` | **Keep** (PR `:476-478`) — library save replay when cache equipment undefined; add regression test if not covered by E |

---

## 8) Branch strategy

**Recommendation:** **Finish on `#616` branch** rebased onto current `origin/master` (includes merged #624 types/docs).

**Why:** B/E hook tests, `filterIdempotentInventoryPatchOps`, autosave conflict wiring, and `use-characters.library-save-merge.test.ts` already live there (`git diff --stat origin/master...origin/cursor/...` — 12 files). A fresh branch would re-cherry-pick the same diff and risks missing test context. Implementation PR = same ClickUp task, new commits after this plan is **Plan approved**.

---

## Done-when

1. One exported inventory-row cleaner; **no** second copy in `clean-for-save` or `relational-lean-save`.
2. `cleanForSave` and relational lean-save both persist **cost** consistently; no `lib-`→0 in production or mock.
3. **(B)** and **(E)** hook tests green; each **fails on `master`** for stated reason.
4. **(C1)** hook toast names `notes` on 409; fails when `use-character-sheet-page-data.ts:412-417` logic restored.
5. `saveIsStale` uses `characterTimestampsMatch` + parsed ordering; test fails on string compare.
6. Mock server under test helpers; FEATURE_INDEX accurate; no spurious unused-export edits.
7. PR: label `high-risk`, template filled, **current head SHA**, body does **not** claim “library add stores cost 0” (SQL: `cost_snapshot` numeric or NULL).
8. **Realms Independent Critic** success on final head; required CI green.

---

## Files that change (implementation PR)

| Path | Change |
|------|--------|
| `src/lib/character/inventory-row-clean.ts` | **New** shared cleaner + tests |
| `src/lib/data-enrichment/clean-for-save.ts` | Use shared cleaner; comment `:407-408` |
| `src/lib/character/relational-lean-save.ts` | Delete duplicate lean item |
| `src/lib/character/inventory-patch.ts` | Remove `lib-` branch; un-export mock-only API; keep filterIdempotent |
| `src/hooks/use-characters.ts` | Fix `saveIsStale` |
| `src/lib/character/dirty-patch.ts` | Drop `TOP_LEVEL_CONFLICT_LABELS`; export trim |
| `src/app/(detail)/characters/[id]/use-character-sheet-page-data.ts` | Keep autosave overwrites (from #616) |
| `src/test/helpers/inventory-cas-mock-server.ts` | **Moved**; NULL cost semantics |
| `src/app/(detail)/characters/[id]/sheet-library-inventory-regression.hook.test.tsx` | C1 hook test; update imports |
| `src/hooks/use-characters.library-save-merge.test.ts` | Timestamp guard test |
| `src/lib/character/inventory-patch.test.ts` | `leanRowForPatchOp` null cost assertion |
| `src/docs/ai/FEATURE_INDEX.md` | Paths only if needed |

---

## Data-loss paths

| Path | Mitigation |
|------|------------|
| Two tabs, autosave 409 | Existing merge + toast; C1 hook test |
| Library add then immediate qty+ | E: idempotent patch + cache replay |
| Out-of-order save response | `saveIsStale` (§6) |
| Unmount before autosave flush | **Out of scope** — see [1dfe8wf4zq1](https://app.clickup.com/t/1dfe8wf4zq1) (`use-auto-save.ts:281-289` clears timers only; no flush on unmount) |

---

## Tests (must-fail-on-master + fail-on-revert)

| Test | Command | Fail on `master` because |
|------|---------|-------------------------|
| B — cost CAS qty | `npx vitest run src/app/(detail)/characters/[id]/sheet-library-inventory-regression.hook.test.tsx -t "stored cost 25"` | `cleanForSave` drops cost → 409 loop |
| E — library qty+ | same file, `-t "library add then first +"` | No `filterIdempotentInventoryPatchOps` / replay |
| C1 — notes toast | same file (new), `-t "notes"` 409 toast | `use-character-sheet-page-data.ts:412-417` equipment-only |
| saveIsStale | `npx vitest run src/hooks/use-characters.library-save-merge.test.ts` | No replay guard / string compare |
| Shared cleaner | `npx vitest run src/lib/character/inventory-row-clean.test.ts` (new) | Duplicate strippers diverge |
| Inventory patch unit | `npx vitest run src/lib/character/inventory-patch.test.ts` | CAS / patch regressions |

---

## Prod impact (read-only, no writes)

- CAS compares `cost_snapshot` as stored (`inventory_row_cas_snapshot`, `sql/schema/0000_baseline_2026-12-01.sql:2550-2560`).
- Removing `lib-`→0 aligns client with NULL/missing cost in DB; no prod rows depend on invented zero.
- Consolidating cleaners reduces silent cost drop on JSON/document path only (relational path already kept cost on `master`).

---

## Rollout matrix

**n/a** — no database or API contract change; client + React Query merge only. Each save state still succeeds or 409s loud via existing CAS RPCs.

---

## Implementation PR body (accuracy)

- Link this plan and ClickUp `86e3juw0a`.
- **Result:** REAL FIX (duplicate stripper removed).
- Record **full head SHA** after push (not #616’s stale SHA).
- Do **not** state that library items persist `cost: 0` by default.