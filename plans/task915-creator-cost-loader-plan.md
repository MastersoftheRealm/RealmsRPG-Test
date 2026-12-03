# TASK-915 replacement plan — empowered cost, loader, sections

**ClickUp:** [1dfe8wf2jc4](https://app.clickup.com/t/1dfe8wf2jc4) (TASK-915) · **Supersedes:** PR [#623](https://github.com/MastersoftheRealm/RealmsRPG-Test/pull/623) (`cursor/creator-sections-pr-a-2840`, head `0af9af5a`, two failed reviews → Root cause).

**Settled product rule (Kadin, Dec 3, 8:55 AM ET):** Final **Energy** for every power, technique, and empowered technique is **`max(1, ceil(raw))`**, including zero parts. **No energy dash anywhere.** Remove `energyFloorApplies` and all parts-count / `hasPositiveEnergy` publish branches tied to dashes (`power-calc.ts:156-173`, breakdown `publishesEnergy` paths). Update `ADR/0029-power-composition-variants.md:21`, `FEATURE_INDEX.md:2179-2181`, and `DECISIONS.md` (Creators / EN changelog quoting Kadin) in **PR A**. **Training Points:** Kadin’s ruling is energy-only — **OPEN QUESTION** below (do not change TP display in these PRs without his OK).

**Other settled rules:** Costs are **computed**, never read from `totals.*` for display after PR B. Range/area steppers stay **max 10** (`power-creator-editor-power-config.tsx:79,132`; `empowered-technique-editor-power-config.tsx:48,77`). Dice amount steppers stay **uncapped** (`technique-creator-editor.tsx:303` `max={20}` today). Oct 25 #451 (`nextMechanicPartToAdd`, ClickUp `86e3jwt68`) must stay on empowered mechanics add. Prod dice scan (Dec 3, read-only): **0/506** empowered rows fail die shape — no data cleanup before dice write-check ships.

---

## 1) Grep inventory (run on `master` before each PR)

| Rule | Copies (file:line) | **Survivor** | **Delete / fold in** |
|------|-------------------|--------------|----------------------|
| Final EN + format | `power-calc.ts:156-173`; `finalizeCompositionEnergy` `power-composition.ts:565-567`; `technique-calc.ts:219-220`; `empowered-technique-calc.ts:73-79`; breakdown `publishesEnergy` `power-energy-breakdown.ts:269-287`, `technique-energy-breakdown.ts:256-274`, `empowered-energy-breakdown.ts:85-106`; `formatEnergyStat` `power-calc.ts:171-172`; UI `library-entity-rows.tsx` spend `—` when energy 0 (`library-entity-rows.test.ts:69-76`); `grid-list-row-columns.ts:50-64` energy-dash exception | **`finalizePowerEnergy` → `max(1, ceil(raw))`**; **`formatEnergyStat` → number only** (PR A) | `energyFloorApplies`; `hasPositiveEnergy` gating publish; dash tests `power-calc.test.ts:642-795`, `technique-energy-breakdown.test.ts:88-107`, `power-composition.test.ts:510`; `publishesEnergy` false branches |
| Saved → payloads | Bootstrap `empowered-technique-bootstrap.ts:205-358` (`\|\| 0`, power `id \|\| name`, no legacy top-level duration/weapon); readers `empowered-technique-display.ts:64-94` (legacy `raw.parts`, `raw.duration`); **salvage** `#623` `empowered-technique-payload.ts:219-321` (`mapSavedPowerRows`, `computeEmpoweredTechniqueEnergyFromSaved`) | **One module** `src/lib/calculators/empowered-saved-record.ts` (extract salvage + legacy fallbacks from display builders) used by bootstrap **and** all readers (PR B) | Duplicate `mapPowerRows`/`mapTechniqueRows` in bootstrap; totals fallbacks in readers |
| Empowered **display** cost | Creator: `useEmpoweredTechniqueCostDerivation` → `calculateEmpoweredTechniqueCosts` `empowered-technique-cost-derivation.ts:78-239`. Readers: `deriveTechniqueDisplay` only `official-technique-list.ts:77-92`, `enrich-techniques.ts:48-76`, `build-empowered-selectable-item.ts:37-58`, `creature-creator-library-selectables.ts:186-187` | **`deriveEmpoweredTechniqueDisplay`** (or reuse `computeEmpoweredTechniqueEnergyFromSaved` + `calculateEmpoweredTechniqueCosts`) in `empowered-technique-display.ts` (PR B) | Stored `totals.energy` / `totals.trainingPoints` reads |
| Section name lists | `POWER_CALC_SECTION_*` `power-mechanic-constants.ts:53-124`; hard-coded arrays `empowered-technique-cost-derivation.ts:269-300`; `#623` `power-creator-section-costs.ts` (branch only) | **`power-mechanic-constants.ts`** (+ derived `TECHNIQUE_ACTION_PART_NAMES` if needed) (PR C) | Inline `actionPartNames` in empowered cost derivation; duplicate section tables in creators |
| Mechanic add #451 | `power-creator-part-actions.ts:12-67` | **`nextMechanicPartToAdd`** shared from `power-creator-part-actions` or `src/lib/game/creator-part-add.ts` (#623 salvage) (PR C) | Empowered first-row add `empowered-technique-part-actions.ts:49-64` |
| Stepper caps | Range/area `max={10}` power + empowered config editors (paths above); dice `max={20}` empowered/technique damage | Keep **10** on range/area; **remove max** on dice steppers (PR C) | — |
| Dice write-check | **Absent on master**; salvage `#623` `library-dice-shape.ts` + `library-persisted-contract.ts` hook | **`library-dice-shape.ts`** on save API (PR C) | — |
| `totals` R/W | **Write:** `use-empowered-technique-creator-workspace.ts:286-288`. **Read:** `official-technique-list.ts:57-92`, `enrich-techniques.ts:35-41,75-76`, `build-empowered-selectable-item.ts:22,37-58`, `creature-creator-library-selectables.ts:185-187`. **Type:** `types/library.ts:113`; validate `library-persisted-contract.ts:370-373` | After B+A: **stop writing** `totals` on save (or write only if external consumer found — none in repo grep); optional follow-up to strip field from contract | All `totals.*` display reads |

**Commands (copy/paste):**

```bash
rg -n 'energyFloorApplies|finalizePowerEnergy|formatEnergyStat|publishesEnergy' src/lib/calculators
rg -n "totals\.(energy|trainingPoints)" src
rg -n 'POWER_CALC_SECTION_|actionPartNames' src
rg -n 'mapPowerRows|mapTechniqueRows|empoweredLibraryRecordToFormState|computeEmpowered' src
rg -n 'nextMechanicPartToAdd|addPowerMechanicPart' src/app
rg -n 'max=\{10\}|max=\{20\}' src/app/\(main\)/*creator*
```

`empoweredSavedRecordPricedPayloadIsEmpty` — **not on master** (no match); do not add unless a future helper is required.

**TP dash / `?? 0` (OPEN QUESTION — list only, no PR decision):** `trainingPointsFactChip` hides undefined/0 `compact-facts.ts:386`; list columns `row.tp ?? '-'` `entity-library-powers-techniques.tsx:222`; creature loadout `tech.tp ?? '-'` `creature-creator-editor-loadout-sections.tsx:374`; `tp > 0 ? … : undefined` chips `official-power-list.ts:147`, `official-technique-list.ts:119`, `library-entity-rows.tsx:462,552`; `Number(totals.trainingPoints ?? 0)` `build-empowered-selectable-item.ts:58`; `totals.trainingPoints ?? 0` `creature-creator-library-selectables.ts:187`; guided `actionType: '—'` when missing `library-selectable-builders.ts:313,340` (action, not TP). Ask Kadin whether TP should floor like EN or keep “no chip when 0”.

---

## 2) PR split, order, stack

| PR | Root cause | Depends on |
|----|------------|------------|
| **B — Saved-record → single payloads + empowered display cost** | Readers use `totals` + flat `deriveTechniqueDisplay`; bootstrap remaps differently → **17 vs 11 EN** and edit/load drift | **First** (or stacked under doc plan only) |
| **A — Universal 1 EN floor, no energy dash** | Forked finalize / dash logic | After **B** (so parity tests use final EN rule) or same release train |
| **C1 — Section table + creator section costs** | Duplicated section ID lists | After A |
| **C2 — #451 empowered + shared part add + steppers** | Mechanic add regression; stepper drift | After C1 or parallel |
| **C3 — Dice write-check** | No server validation of die shape | After C2 (high-risk save path) |

**Do not** mix section extraction into PR A. Salvage from #623: `empowered-technique-payload.ts` (saved mappers), `power-creator-section-costs.ts`, `library-dice-shape.ts`, `creator-part-add.ts` — **not** the bundled test regressions or `creator-section-fork-drift.test.ts` assertions that pass on master today.

**Power lookup rule (PR B):** codex part **id first**, then **name** when `matchByName` (bootstrap library load uses name fallback `empowered-technique-bootstrap.ts:222-224`; technique rows already document id-first `255-258`). Power rows align with technique: id-first, name only for legacy library JSON.

---

## 3) Per-PR done-when, risk, tests, prod impact

### PR B — `cursor/task915-saved-record-mapper-*` · **high-risk** (loads what saves)

**Files:** new `src/lib/calculators/empowered-saved-record.ts`; `empowered-technique-bootstrap.ts` (call shared mapper, delete local mappers); `empowered-technique-display.ts` (+ `deriveEmpoweredTechniqueDisplay`); `official-technique-list.ts`, `enrich-techniques.ts`, `build-empowered-selectable-item.ts`, `creature-creator-library-selectables.ts`; tests; `FEATURE_INDEX.md` paths.

**Done when:** Same prod empowered JSON through **bootstrap `empoweredLibraryRecordToFormState`** and through **each reader** yields identical `calculateEmpoweredTechniqueCosts` EN/TP; legacy top-level `duration`/`parts`/`damage` still load; no `totals.*` read for EN/TP display.

**Tests (fail on master, pass after, fail if reverted):**
- `empowered-cost-parity.test.ts` — fixture reproducing **17 vs 11** (stored totals vs recomputed).
- Round-trip: save payload from workspace → mapper → costs === creator hook.
- Regression: `technique-creator-parts-save.test.ts` empowered reload still passes via shared mapper.

**Prod impact table (read-only):** script in PR runs `computeEmpoweredTechniqueEnergyFromSaved` on all empowered techniques (user + public lists), columns: `id`, `name`, `stored_totals_energy`, `computed_energy`, `delta`; attach to PR body. Query `codex_parts` separately for part DB (no writes).

**Players:** Library, sheet, and creature pickers show the same EN as the empowered editor for saved techniques.

**Data loss:** Load by `editId` only replaces form state; draft cache unchanged. Two tabs: last save wins (existing).

---

### PR A — `cursor/task915-en-floor-min1-*` · **high-risk** (game rules display + `src/lib/calculators`)

**Files:** `power-calc.ts`; callers dropping `hasPositiveEnergy`/`energyFloorApplies`; breakdown files above; composition finalize; `formatEnergyStat` consumers; remove energy-dash UI exceptions (`grid-list-row-columns.ts`, sheet spend controls where energy was `—`); `ADR/0029:21`, `FEATURE_INDEX.md:2179-2181`, `DECISIONS.md` (quote Kadin Dec 3 8:55 AM ET, supersede Nov 10 dash bullets at `DECISIONS.md:39-41,60`).

**Done when:** `finalizePowerEnergy(0)` === 1; `formatEnergyStat` never returns `—`; grep shows no energy-dash branches in calculators; CI updates dash tests to expect **1 EN**.

**Tests:** Replace `power-calc.test.ts:655+` dash suite with min-1 floor suite; empowered/power/technique empty-parts → 1 EN; visual/regression may shift EN columns (QA note).

**Prod impact:** Recompute EN for all library powers/techniques/empowered (read-only table: % unchanged vs old stored `totals`); expect widespread EN display change for “empty” drafts — **intentional per Kadin**.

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
| Character sheet EN spend at 0 | Today dash `library-entity-rows.test.ts:69-76`; **uncertain** whether spend control should show 1 EN after A — confirm in PR A review |
| Stop writing `totals` | **Recommend yes** after B+A; no in-repo reader left except contract/type; **uncertain** if VTT/export reads JSON outside repo (grep found none) |
| TP display | **OPEN QUESTION** — see §1 list |
| Stack merge order | B → A → C1 → C2 → C3 |

---

## Plan exit (AGENTS.md)

Task → **Plan** with this file linked → Critic approves → **Plan approved** (high-risk: Kadin product OK on EN rule change in PR A) → implementation one PR per row above.