# TASK-915 replacement plan — empowered cost, loader, sections

**ClickUp:** [1dfe8wf2jc4](https://app.clickup.com/t/1dfe8wf2jc4) (TASK-915) · **Supersedes:** PR [#623](https://github.com/MastersoftheRealm/RealmsRPG-Test/pull/623) (`cursor/creator-sections-pr-a-2840`, head `0af9af5a`, two failed reviews → Root cause).

**Settled product rules (PR A):**

- **Energy (Kadin, Dec 3, 8:55 AM ET):** Final EN for every power, technique, and empowered technique is **`max(1, ceil(raw))`**, including zero parts. **No energy dash.** Delete `energyFloorApplies` and every “unfinished / not calculable” publish branch (`power-calc.ts:156-173`, breakdown `publishesEnergy` paths). Doc text must match: **`ADR/0029-power-composition-variants.md:21,25`** (drop dash / “nothing positive” publish language; Randomize empty still **1 EN** via finalize), **`FEATURE_INDEX.md:2179-2181`** (no dash floor prose; state `max(1, ceil(raw))` only), **`DECISIONS.md`** (quote Kadin Dec 3; supersede Nov 10 EN dash bullets at `:39-41,60`).

- **Training Points (Critic review ruling, Dec 3):** **No TP floor.** On **power / technique / empowered cost columns only**, show the **computed** `totalTP` exactly (**0 is valid**). No dash, no `?? 0` display fallback, no `totals.trainingPoints` read, no `tp > 0 ? hide`. **Out of scope for PR A:** omitting a zero TP chip in compact part/equipment layouts (layout choice, not a cost fallback).

**Other settled rules:** Costs are **computed**, never read from `totals.*` for display after PR B. Range/area steppers stay **max 10** (`power-creator-editor-power-config.tsx:79,132`; `empowered-technique-editor-power-config.tsx:48,77`). Dice amount steppers stay **uncapped** (`technique-creator-editor.tsx:303` `max={20}` today). Oct 25 #451 (`nextMechanicPartToAdd`, ClickUp `86e3jwt68`) must stay on empowered mechanics add. Prod dice scan (Dec 3, read-only): **0/506** empowered rows fail die shape — no data cleanup before dice write-check ships.

---

## 1) Grep inventory (run on `master` before each PR)

| Rule | Copies (file:line) | **Survivor** | **Delete / fold in** |
|------|-------------------|--------------|----------------------|
| Final EN + format | `power-calc.ts:156-173`; `finalizeCompositionEnergy` `power-composition.ts:565-567`; `technique-calc.ts:219-220`; `empowered-technique-calc.ts:73-79`; breakdown `publishesEnergy` `power-energy-breakdown.ts:269-287`, `technique-energy-breakdown.ts:256-274`, `empowered-energy-breakdown.ts:85-106`; `formatEnergyStat` `power-calc.ts:171-172`; UI `library-entity-rows.tsx` spend `—` when energy 0 (`library-entity-rows.test.ts:69-76`); `grid-list-row-columns.ts:50-64` energy-dash exception | **`finalizePowerEnergy` → `max(1, ceil(raw))`**; **`formatEnergyStat` → number only** (PR A) | `energyFloorApplies`; `hasPositiveEnergy` gating publish; dash tests `power-calc.test.ts:642-795`, `technique-energy-breakdown.test.ts:88-107`, `power-composition.test.ts:510`; `publishesEnergy` false branches |
| Saved → payloads | Bootstrap `empowered-technique-bootstrap.ts:205-358` (`duration: data.power?.duration \|\| base.duration` at `:350` — **ignores** top-level `raw.duration`); readers `buildEmpoweredPowerDocument` `empowered-technique-display.ts:76` (`power.duration ?? raw.duration`); other legacy merges `empowered-technique-display.ts:64-94`; **salvage** `#623` `empowered-technique-payload.ts:219-321` | **One module** `src/lib/calculators/empowered-saved-record.ts` (shared mapper + same legacy fallbacks) for bootstrap **and** readers (PR B) | Duplicate `mapPowerRows`/`mapTechniqueRows` in bootstrap; reader-only legacy paths |
| Empowered **display** cost | Creator: `useEmpoweredTechniqueCostDerivation` → `calculateEmpoweredTechniqueCosts` `empowered-technique-cost-derivation.ts:78-239`. Readers: flat `deriveTechniqueDisplay` and/or stored totals `official-technique-list.ts:77-92`, `enrich-techniques.ts:48-76`, `build-empowered-selectable-item.ts:37-58`, `creature-creator-library-selectables.ts:186-187` | **`deriveEmpoweredTechniqueDisplay`** via shared saved-record payloads + `calculateEmpoweredTechniqueCosts` (PR B) | Stored `totals.*` reads; technique-only cost for empowered rows |
| Section name lists | `POWER_CALC_SECTION_*` `power-mechanic-constants.ts:53-124`; hard-coded arrays `empowered-technique-cost-derivation.ts:269-300`; `#623` `power-creator-section-costs.ts` (branch only) | **`power-mechanic-constants.ts`** (+ derived `TECHNIQUE_ACTION_PART_NAMES` if needed) (PR C) | Inline `actionPartNames` in empowered cost derivation; duplicate section tables in creators |
| Mechanic add #451 | `power-creator-part-actions.ts:12-67` | **`nextMechanicPartToAdd`** shared from `power-creator-part-actions` or `src/lib/game/creator-part-add.ts` (#623 salvage) (PR C) | Empowered first-row add `empowered-technique-part-actions.ts:49-64` |
| Stepper caps | Range/area `max={10}` power + empowered config editors (paths above); dice `max={20}` empowered/technique damage | Keep **10** on range/area; **remove max** on dice steppers (PR C) | — |
| Dice write-check | **Absent on master**; salvage `#623` `library-dice-shape.ts` + `library-persisted-contract.ts` hook | **`library-dice-shape.ts`** on save API (PR C) | — |
| **TP display** (power/technique/empowered **cost columns**) | `tp > 0 ? undefined` / dash: `official-power-list.ts:147`, `official-technique-list.ts:119`, `library-selectable-builders.ts:793`, `guided-creator/powers-techniques-l2.ts:149,197`, `library-entity-rows.tsx:462,552`, `entity-library-powers-techniques.tsx:222`, `creature-creator-editor-loadout-sections.tsx:374`, `build-empowered-selectable-item.ts:58` (`Number(…?? 0) \|\| undefined`), sheet `library-entity-rows.tsx:531` (`storedTp`) | Show computed `tp` in **EN/TP list columns and sheet GLR cost facts**; `0` shows as `0` (PR A) | `-`/`—` in TP columns; `tp > 0` hide; `storedTp`; empowered `Number(…?? 0) \|\| undefined` |
| `totals` R/W | **Write:** `use-empowered-technique-creator-workspace.ts:286-288` (remove in B). **Read:** `official-technique-list.ts:57-92`, `enrich-techniques.ts:35-41,75-76`, `build-empowered-selectable-item.ts:22,37-58`, `creature-creator-library-selectables.ts:185-187`. **Contract:** `totals` is an allowed optional key `library-persisted-contract.ts:70`; validation only when present `library-persisted-contract.ts:372-373` (omit `totals` — valid; existing saves with `totals` still accepted) | B **stops writing** `totals`; B removes all display reads | `totals` in new saves |

**Commands (copy/paste):**

```bash
rg -n 'energyFloorApplies|finalizePowerEnergy|formatEnergyStat|publishesEnergy' src/lib/calculators
rg -n "totals\.(energy|trainingPoints)" src
rg -n 'tp > 0|row\.tp \?\?|storedTp' src/lib/library src/components/character-sheet src/hooks/add-library-item src/app/\(main\)/{library,creature-creator}
rg -n 'POWER_CALC_SECTION_|actionPartNames' src
rg -n 'mapPowerRows|mapTechniqueRows|empoweredLibraryRecordToFormState|computeEmpowered' src
rg -n 'nextMechanicPartToAdd|addPowerMechanicPart' src/app
rg -n 'max=\{10\}|max=\{20\}' src/app/\(main\)/*creator*
```

`empoweredSavedRecordPricedPayloadIsEmpty` — **not on master** (no match); do not add.

**PR B removes:** all **`totals.energy` / `totals.trainingPoints` reads** (paths above). **PR B test:** fails on master if any reader still prefers `totals.trainingPoints` or `totals.energy` over recomputed costs.

**PR A removes (TP cost columns + EN only):** paths in **TP display** row; not Codex admin `CodexPartsTab.tsx:124`, not `part-display.ts`, not `equipment-list.ts`, not creature stat-block TP chips, not `trainingPointsFactChip` null-at-0 on part/equipment compact lists. **PR A tests:** zero-TP **official list / sheet GLR** row shows `0`; empty-parts → **1 EN**; no stored-totals assertions (those are B).

---

## 2) PR split, order, stack

| PR | Root cause | Depends on |
|----|------------|------------|
| **B — Saved-record → single payloads + empowered display cost** | Same JSON, different field mapping: e.g. legacy **top-level `duration`** merged in `buildEmpoweredPowerDocument` (`empowered-technique-display.ts:76`) but bootstrap uses only `data.power?.duration` (`empowered-technique-bootstrap.ts:350`) → library **17 EN** vs creator **11 EN** (not “stored totals vs recomputed”) | **First** |
| **A — Universal 1 EN floor, no energy dash** | Forked finalize / dash logic | After **B** |
| **C1 — Section table + creator section costs** | Duplicated section ID lists | After A |
| **C2 — #451 empowered + shared part add + steppers** | Mechanic add regression; stepper drift | After C1 or parallel |
| **C3 — Dice write-check** | No server validation of die shape | After C2 (high-risk save path) |

**Do not** mix section extraction into PR A. Salvage from #623: `empowered-technique-payload.ts` (saved mappers), `power-creator-section-costs.ts`, `library-dice-shape.ts`, `creator-part-add.ts` — **not** the bundled test regressions or `creator-section-fork-drift.test.ts` assertions that pass on master today.

**Power lookup rule (PR B):** codex part **id first**, then **name** when `matchByName` (bootstrap library load uses name fallback `empowered-technique-bootstrap.ts:222-224`; technique rows already document id-first `255-258`). Power rows align with technique: id-first, name only for legacy library JSON.

---

## 3) Per-PR done-when, risk, tests, prod impact

### PR B — `cursor/task915-saved-record-mapper-*` · **high-risk** (loads what saves; stops writing `totals`)

**Files:** new `src/lib/calculators/empowered-saved-record.ts`; `empowered-technique-bootstrap.ts` (shared mapper, legacy top-level fields); `empowered-technique-display.ts` (+ `deriveEmpoweredTechniqueDisplay`); reader call sites; **remove** `totals` from save object `use-empowered-technique-creator-workspace.ts:286-288`; tests; `FEATURE_INDEX.md` paths. **Contract:** omitting `totals` on save is already valid (`library-persisted-contract.ts:372-373` — error only if `totals` is present and not a plain object). Add/adjust contract test: empowered technique body **without** `totals` passes validation.

**Done when:** Legacy empowered row (top-level `duration` / `parts` / `damage` / `weapon`) through **each reader** and through **`empoweredLibraryRecordToFormState`** yields identical `calculateEmpoweredTechniqueCosts` EN and TP; bootstrap maps the same legacy fields the readers use; no `totals.*` read; new saves omit `totals`.

**Tests (fail on master, pass after, fail if reverted):**
- **`empowered-cost-parity.test.ts`** — fixture with **legacy top-level `duration`** (and any other divergent legacy fields cited in grep): same record through bootstrap **and** each reader → **equal EN and TP** (reproduces 17 vs 11 on master).
- **Stored totals:** assert no reader uses `totals.energy` / `totals.trainingPoints` when mapper + calc exist.
- **Legacy save round-trip (data-loss guard):** legacy saved row → `empoweredLibraryRecordToFormState` → build **real** workspace save payload (same path as `use-empowered-technique-creator-workspace` save) → shared mapper → same costs; assert **duration, parts, damage, weapon** (and other legacy merges) are **not dropped** from the nested save shape (next save must not silently lose top-level-only data).
- Hook parity: workspace save payload → mapper → costs === live creator hook.
- Regression: `technique-creator-parts-save.test.ts` empowered reload via shared mapper.

**Prod impact (read-only, no service-role in repo):** Web Manager (or implementer) runs impact **once** via **Supabase connector export** or another **anon-safe / dashboard** path — **no committed script** that requires `service_role` or secrets in the PR. Paste the resulting table into **PR B body** with a short “how produced” note (source query/export, date, row count). Suggested columns: `id`, `name`, `reader_energy`, `bootstrap_energy`, `reader_tp`, `bootstrap_tp`, `delta_en`, `flag_legacy_duration`. Load `codex_parts` separately for mapper tests (existing CI DB or fixture). **No production writes.**

**Players:** Library, sheet, and creature pickers match the empowered editor for saved techniques.

**Data loss:** Round-trip test above is the gate. Until bootstrap honors legacy top-level fields, open-in-editor + save can reshape JSON; B must preserve legacy merges in the nested save. Load by `editId` only replaces form state; draft cache unchanged. Two tabs: last save wins (existing).

---

### PR A — `cursor/task915-en-floor-min1-*` · **high-risk** (game rules display + `src/lib/calculators` + TP cost columns)

**Files:** `power-calc.ts`; callers dropping `hasPositiveEnergy`/`energyFloorApplies`; breakdown + composition finalize; `formatEnergyStat` consumers; energy-dash UI (`grid-list-row-columns.ts:50-64`, `library-entity-rows.tsx` spend); **TP display** row paths only; `ADR/0029:21,25`, `FEATURE_INDEX.md:2179-2181`, `DECISIONS.md`.

**Done when:** `finalizePowerEnergy(0)` === 1; no energy dash in calculators or power/technique/empowered list UIs; computed **TP 0** visible in **TP cost columns** and sheet GLR training-points fact; no `tp > 0` hide on those surfaces.

**Tests:** Replace `power-calc.test.ts:655+` with min-1 EN suite; zero-TP official/sheet row shows `0` (not `-`, not blank column); empty-parts → **1 EN**; visual regression note for EN columns. **No** stored-`totals` tests (B only).

**Prod impact:** Same **connector / anon-safe** process as B; table in **PR A body** (recomputed EN/TP for powers, techniques, empowered after finalize rule); note how produced. **No service-role script in repo.**

---

### PR C — sections / steppers / dice (split if review size demands)

**C1 standard → high-risk if touching save:** Unify section costs on `POWER_CALC_SECTION_IDS`; wire `power-creator-cost-derivation.ts`, `empowered-technique-cost-derivation.ts`, `technique-creator-section-costs.ts` to one lookup; delete `empowered-technique-cost-derivation.ts:269-300` arrays.

**C2 high-risk:** `empowered-technique-part-actions.ts` call shared `nextMechanicPartToAdd`; dice steppers drop `max`; range/area keep 10.

**C3 high-risk:** Port `library-dice-shape.ts` + contract test from #623; wire save validation.

**Tests:** `power-creator-part-actions.test.ts` behavior locked; new test empowered mechanic add skips selected id; dice save rejects bad shape; **do not** import #623 tests that pass on master without failing pre-fix.

---

## 4) #623 disposition

When replacement PR B opens: close #623 **Cancelled** with link to this plan and PR B; cherry-pick salvage only; **delete** `cursor/creator-sections-pr-a-2840` after salvage merged into replacement branches.

---

## 5) Forks, dead code, uncertainties

| Item | Notes |
|------|--------|
| `technique-creator-section-costs.ts` on master | Already exists; C1 extends it — do not fork a third section helper |
| `#623` `creator-section-fork-drift.test.ts` | **Not on master**; rewrite as post-C1 guard, not copy wholesale |
| `empowered-saved-record` filename | Salvage lives inside #623 `empowered-technique-payload.ts:219+`; split to `empowered-saved-record.ts` in B |
| Character sheet EN spend at 0 | After A: spend control shows **1 EN** (no dash) — update `library-entity-rows.test.ts:69-76` |
| `totals` on old rows | B stops writing; old `totals` on existing JSON ignored by readers; contract still allows optional `totals` on read/update |
| Stack merge order | B → A → C1 → C2 → C3 |

---

## Plan exit (AGENTS.md)

Task → **Plan** with this file linked → Critic approves → **Plan approved** (high-risk: Kadin product OK on EN rule change in PR A; TP display = Critic ruling, no second product OK) → implementation one PR per row above.