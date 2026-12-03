# Plan: #616 replacement — one inventory-row cleaner

**Status:** Plan only (replacement for failed PR #616 / #615). Revised per critic on PR #631 (`8347e7e5`).  
**Task:** [86e3juw0a](https://app.clickup.com/t/86e3juw0a)  
**Supersedes implementation approach on:** `cursor/library-inventory-minimal-bce-86e3juw0a-92e7` (PR #616).  
**Root cause:** Duplicate inventory-row strippers on `master` — `cleanItem` (`src/lib/data-enrichment/clean-for-save.ts:419-445`) and `leanInventoryItemForRelationalSave` (`src/lib/character/relational-lean-save.ts:46-69`). Lean-save keeps `cost` (`:66-67`); `cleanForSave` drops it → CAS 409 loop **(B)**.

**Keep from #616:** **(B)** cost CAS; **(E)** `filterIdempotentInventoryPatchOps` + `mergeCharacterSaveResultIntoDetailQuery` replay; autosave conflict list + hook tests where cited.

**Risk:** **HIGH** (saves). No SQL / Supabase / env in scope.

---

## Field-by-field diff (`master` only)

Sources: `git show origin/master:src/lib/data-enrichment/clean-for-save.ts` (`:419-445`), `git show origin/master:src/lib/character/relational-lean-save.ts` (`:46-69`).

| Field / rule | `cleanItem` (`clean-for-save.ts`) | `leanInventoryItemForRelationalSave` (`relational-lean-save.ts`) | Survivor (union) justification |
|--------------|-------------------------------------|-------------------------------------------------------------------|--------------------------------|
| **Input: string** | `:420` → `{ name: item }` | `:47` → `{ name: item }` | **Keep** — legacy name-only rows. |
| **Input: non-object** | `:444` → `null` | `:48` → `null` | **Keep**. |
| **`id`** | `:424` if truthy | `:51` if truthy | **Keep** — library/codex lookup key (`clean-for-save.ts:409`). |
| **`inventoryRowId`** | `:425-426` trim if non-empty string | `:52-53` same | **Keep** — relational row identity + CAS (`inventory-patch.ts:251+`). |
| **`type` with `inventoryRowId`** | `:427-428` if string | `:54` if string | **Keep** — comment `:427-428`: CAS `custom_type` / `inventory_row_cas_snapshot` (`sql/schema/0000_baseline_2026-12-01.sql:2550-2560`). Not re-derived on save. |
| **`name`** | `:430` if truthy | `:56` if truthy | **Keep**. |
| **`equipped`** | `:431` → only `true` stored | `:57` same | **Keep** — omit-false pattern. |
| **`quantity`** | `:432-433` store `0` or any value `≠ 1` | `:58` same | **Keep** — default 1 omitted. |
| **`type` + `description` for `custom-*` ids** | `:435-440` (`idStr.startsWith('custom-')`) | `:59-64` same | **Keep** — one-off rows not in codex (`clean-for-save.ts:434-435`). |
| **`cost`** | **Omitted** | `:66-67` finite number only | **Keep lean rule** — `character_inventory.cost_snapshot` is persisted; read RPC emits `'cost', i.cost_snapshot` (`sql/characters-relational-read-rpc.sql:160`). **Not** re-derived on sheet load: `enrich-items.ts:17-162` adds damage/properties/range/armor, **no** `cost` / `gold_cost`. Comment at `clean-for-save.ts:408` is wrong for relational **row snapshot** cost (fix in §2). |
| **`properties`, `damage`, `description` (codex), `armorValue`, …** | Not in `cleanItem` | Not in lean cleaner | **Omit on save** — derived in `enrich-items.ts:85-134` from library/codex on **display** load. Stripping them is intentional; union does not add them. |
| **`inventory` array on equipment** | Deleted at `clean-for-save.ts:459-460` | N/A (lean only maps bucket keys `:150-171`) | **Keep** delete in `cleanForSave` only — redundant bucket (`clean-for-save.ts:416`). |

**Call:** Survivor = **union of both algorithms + `cost` from lean-save**. No field dropped except codex-derived fields above (evidence: enrich path). **Only prod gap today is `cost`** on the `cleanForSave` path; all other rules already match line-for-line.

---

## 1) Grep inventory (unchanged commands)

```bash
git fetch origin master cursor/library-inventory-minimal-bce-86e3juw0a-92e7
rg -n 'cleanItem|leanInventoryItemForRelationalSave' src --glob '!**/*.test.*'
rg -n 'inventoryRowCasSnapshot|leanRowForPatchOp|applyInventoryPatchToEquipment|filterIdempotentInventoryPatchOps' src --glob '!**/*.test.*'
rg -n 'cost' src/lib/data-enrichment/clean-for-save.ts src/lib/character/relational-lean-save.ts src/lib/character/inventory-patch.ts
git grep -n "startsWith('lib-')" origin/cursor/library-inventory-minimal-bce-86e3juw0a-92e7 -- '*.ts'
```

**ONE survivor module:** `src/lib/character/inventory-row-clean.ts` → `leanInventoryRowForCharacterSave`. **Delete** inline `cleanItem` and `leanInventoryItemForRelationalSave` bodies.

---

## 2) Shared cleaner + comment

- Implement union table above in `inventory-row-clean.ts`.
- `clean-for-save.ts:419-457` → shared cleaner.
- `relational-lean-save.ts:46-69` → delete; call shared at `:154-168`.
- Fix `clean-for-save.ts:407-408`: relational snapshots keep stored `cost`; codex **display** fields still come from `enrich-items.ts` on load.

---

## 3) Drop `lib-` → `cost: 0` (PR lines)

Remove: `clean-for-save.ts:438-440`, `inventory-patch.ts:497-498`, `inventory-cas-mock-server.ts:73-74` (PR). Cost = finite number or null / absent per `inventory-patch.ts:175`, `:200`.

---

## 4) Mock move + FEATURE_INDEX

Move `inventory-cas-mock-server.ts` out of `src/lib/character/`; NULL `cost_snapshot` semantics (`sql/schema/0000_baseline_2026-12-01.sql:2560`). Drop exported `inventoryCasExpectedMatchesRow`; revert #616 FEATURE_INDEX / `ApiError` allowlist churn per prior plan.

---

## 5) Tests — shared cleaner **parity** (not “module missing on master”)

**Invalid:** “`inventory-row-clean.test.ts` fails on master because file absent.”

**Valid:** `src/lib/character/inventory-row-clean-parity.test.ts` (or split across existing files) exercises **both production entry points** on `master`:

| Case | Entry A | Entry B | Fixture row | Assert |
|------|---------|---------|-------------|--------|
| Stored cost | `cleanForSave(character).equipment.items[0]` | `leanEquipmentForRelationalSave(character.equipment).items[0]` (`relational-lean-save.ts:142-174`) | `inventoryRowId`, `id`, `name`, `quantity`, `cost: 25` | Deep equal row objects |
| Missing / null cost | same | same | same row without `cost` (or `cost: null`) | Deep equal; neither injects `cost` |

**Fails on `master`:** cost case — `cleanForSave` drops `cost`; lean-save keeps it (`relational-lean-save.ts:66-67`).

**After shared module:** both paths call same helper → parity passes.

**Mandatory:** `inventory-patch.test.ts` — `applyInventoryPatchToEquipment(null, addPatch)` produces `{}` with row in bucket (PR `inventory-patch.ts:476-478`). **Fails on `master`:** `inventory-patch.ts:444` returns `equipment` unchanged when null.

**C1 hook test:** 409 + dirty `notes` → toast contains `notes` via `useCharacterSheetPageData`; fails on `master` `use-character-sheet-page-data.ts:412-417` (equipment-only list).

---

## 6) `saveIsStale` (PR `use-characters.ts:88-91`)

**Grep:** `isStaleCharacterWrite` / `characterTimestampsMatch` — `src/lib/character/dirty-patch.ts:22-42`; used for **save lock mismatch** (`save-lock.ts:7-18`, `isStaleCharacterWrite` in `character-resource-sync.test.ts:63`). **Do not** use `isStaleCharacterWrite` for out-of-order merge: it is directionless (`!characterTimestampsMatch` only).

**Critic M3:** Removing `saveIsStale` does not fail `stale save merge does not clobber newer local qty` — replay is **add-only** and `filterIdempotentInventoryPatchOps` drops duplicate adds (`inventory-patch.ts:97-109` PR).

**Concrete clobber without guard:** stale response **regresses `character.updatedAt`** in the detail cache (`use-characters.ts:95-97` applies `result.updatedAt` when `!saveIsStale`), breaking the next `characterLockToken` / save lock (`save-lock.ts:18` uses `characterTimestampsMatch`). Equipment qty may survive; **lock token** does not.

**Keep guard** with test that fails when removed:

- **Test:** `use-characters.library-save-merge.test.ts` — `stale save merge does not regress updatedAt` (replace or augment qty test): cache at `2026-01-03T00:00:00.000Z`, stale library result `2026-01-02T00:00:00.000Z` → expect cache `updatedAt` stays `2026-01-03…`.
- **Implementation:** add `isOutOfOrderSaveResponse(cacheAt, responseAt)` next to `isStaleCharacterWrite` in `dirty-patch.ts` (reuse `characterTimestampsMatch` + `Date.parse` ordering — same primitives as `:22-30`, not a duplicate ad-hoc block in `use-characters.ts`). True when timestamps differ **and** response is strictly older.

**If implementer cannot reproduce `updatedAt` regression in the hook test:** drop `saveIsStale` and replay gates as dead code; document on task.

---

## 7) Non-blocking

Drop `TOP_LEVEL_CONFLICT_LABELS` (PR `dirty-patch.ts:319-322`); trim `listEquipmentConflictRemoteOverwrites` export; document `leanRowForPatchOp` null cost (PR `:232-233`).

---

## 8) Branch strategy

Rebase **`cursor/library-inventory-minimal-bce-86e3juw0a-92e7`** onto `origin/master` after plan approval (tests B/E/C1 already there).

---

## Done-when + mutation gate

| # | Requirement |
|---|-------------|
| 1 | One shared cleaner; no second inline copy. |
| 2 | Parity test green; no `lib-`→0. |
| 3 | B, E, C1 hook, null-equipment tests green. |
| 4 | High-risk label; accurate PR body; critic green. |

**Revert mutations** (each must flip a **named** test from pass → fail):

| ID | Mutation | Test expected to fail |
|----|----------|------------------------|
| **M1** | Drop `cost` handling in shared cleaner (restore `cleanForSave`-only omission) | `inventory-row-clean-parity` — “stored cost” / `cleanForSave relational CAS cost (B)` |
| **M2** | Restore second inline `leanInventoryItemForRelationalSave` (remove shared import) | `inventory-row-clean-parity` — both entry points diverge |
| **M3** | Remove `saveIsStale` / out-of-order guard (if kept) | `stale save merge does not regress updatedAt` |
| **M4** | Revert `use-character-sheet-page-data.ts` to equipment-only `listEquipmentConflictRemoteOverwrites` (`master` `:412-417`) | C1 hook — toast does not name `notes` |
| **M5** | Remove `filterIdempotentInventoryPatchOps` + replay block (`use-characters.ts` PR `:101-107`) | `replaying the same library save merge does not duplicate weapon rows` or E hook `library add then first +` |
| **M6** | `applyInventoryPatchToEquipment` returns `equipment` when null (`master` `:444`) | `applyInventoryPatchToEquipment(null, …)` mandatory test |

---

## Files (implementation PR)

`inventory-row-clean.ts`, `inventory-row-clean-parity.test.ts`, `clean-for-save.ts`, `relational-lean-save.ts`, `inventory-patch.ts`, `dirty-patch.ts` (+ optional `isOutOfOrderSaveResponse`), `use-characters.ts`, `use-character-sheet-page-data.ts`, test helper mock move, `inventory-patch.test.ts`, `use-characters.library-save-merge.test.ts`, `sheet-library-inventory-regression.hook.test.tsx`, `FEATURE_INDEX.md` as needed.

---

## Data-loss / out of scope

409 merge + library replay (E); **updatedAt** regression (§6); unmount flush → [1dfe8wf4zq1](https://app.clickup.com/t/1dfe8wf4zq1) (`use-auto-save.ts:281-289`).

---

## Prod impact (read-only)

`cost_snapshot` NULL or numeric in CAS (`sql/schema/0000_baseline_2026-12-01.sql:2550-2560`). No `lib-` row ids in prod inventory (critic retest).

---

## Rollout

n/a — client-only.