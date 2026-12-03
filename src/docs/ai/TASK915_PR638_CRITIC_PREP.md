## ClickUp
- Task: [Empowered technique costs: one loader, one energy floor, one section table](https://app.clickup.com/t/1dfe8wf2jc4)
- Plan: [Plan comment 1600280000041287](https://app.clickup.com/t/1dfe8wf2jc4) — **PR A — `cursor/task915-en-floor-min1-*`**
- Related: PR B merged [#633](https://github.com/MastersoftheRealm/RealmsRPG-Test/pull/633) (26038af6)

## Result: REAL FIX

Single owner `finalizePowerEnergy` → `max(1, ceil(raw))` for every power, technique, and empowered technique; energy dashes and `publishesEnergy` gating removed; computed **0 TP** shown in plan-listed EN/TP cost columns.

**Review rounds: 0**

## Run notes

- Model: **composer-2.5**
- Stacked after PR B on `master` at 26038af6
- Local: `npm run typecheck`, `npm run tasks:validate-index` on head before push.


## Creature loadout TP (prod-impact follow-up)

**REAL FIX (regression):** Loadout had `published.priced ? published.tp : 0`, which forced **0** on unpriced creature technique snapshots (no parts) instead of stored TP. Column now uses `publishedTechniqueTrainingPoints(...).tp` via `creatureLoadoutTechniqueTrainingPointsColumn` (same helper as master's stored fallback, numeric **0** when nothing stored).

**Audit:** Other PR A `?? '-'` → `0` changes are on paths that always have recomputed `display.tp` / `row.tp` (official, guided, sheet GLR, empowered, entity library). They do not read raw creature snapshot `tech.tp` when unpriced.

**Test + mutation:** `creature-creator-editor-loadout-sections.test.ts` — snapshot `tp: 2`, `parts: []` → column **2**. Reverting to `priced ? tp : 0` fails: `expected 2 to be 0`.


## Grep inventory (plan copy/paste commands)

### `master` @ 26038af64d3704862bb88d12cfe7267f1fabcbff

```
=== REV: 26038af6 ===
### rg -n 'energyFloorApplies|finalizePowerEnergy|formatEnergyStat|publishesEnergy' src/lib/calculators
src/lib/calculators/technique-creator-section-costs.ts:6:import { finalizePowerEnergy } from './power-calc';
src/lib/calculators/technique-creator-section-costs.ts:34:  const totalEnergy = finalizePowerEnergy(energyRaw, hasPositiveEnergy);
src/lib/calculators/technique-creator-section-costs.ts:91:    totalEnergy: finalizePowerEnergy(energyRaw, hasPositiveEnergy),
src/lib/calculators/power-calc.test.ts:12:  finalizePowerEnergy,
src/lib/calculators/power-calc.test.ts:13:  formatEnergyStat,
src/lib/calculators/power-calc.test.ts:642:describe('finalizePowerEnergy', () => {
src/lib/calculators/power-calc.test.ts:644:    expect(finalizePowerEnergy(0)).toBe(0);
src/lib/calculators/power-calc.test.ts:645:    expect(finalizePowerEnergy(-30)).toBe(0);
src/lib/calculators/power-calc.test.ts:646:    expect(finalizePowerEnergy(0.1)).toBe(1);
src/lib/calculators/power-calc.test.ts:647:    expect(finalizePowerEnergy(8.25)).toBe(9);
src/lib/calculators/power-calc.test.ts:648:    expect(finalizePowerEnergy(0, false)).toBe(0);
src/lib/calculators/power-calc.test.ts:649:    expect(finalizePowerEnergy(-2, true)).toBe(1);
src/lib/calculators/power-calc.test.ts:707:    expect(formatEnergyStat(energy)).toBe('—');
src/lib/calculators/power-calc.test.ts:795:    expect(formatEnergyStat(reduced.totalEnergy)).toBe(1);
src/lib/calculators/power-composition.ts:23:  finalizePowerEnergy,
src/lib/calculators/power-composition.ts:24:  formatEnergyStat,
src/lib/calculators/power-composition.ts:567:  return finalizePowerEnergy(raw, hasPositiveEnergy);
src/lib/calculators/power-composition.ts:1235:  const totalStat = formatEnergyStat(res.energy);
src/lib/calculators/technique-energy-breakdown.ts:10:import { energyFloorApplies, finalizePowerEnergy, formatEnergyStat } from './power-calc';
src/lib/calculators/technique-energy-breakdown.ts:171:  const totalEnergy = finalizePowerEnergy(energyRaw, hasPositiveEnergy);
src/lib/calculators/technique-energy-breakdown.ts:256:  const publishesEnergy = energyFloorApplies(analysis.hasPositiveEnergy, energyRaw);
src/lib/calculators/technique-energy-breakdown.ts:258:    publishesEnergy && totalEnergy > 0 && !nearlyEqual(energyRaw, totalEnergy) && energyRaw > 0;
src/lib/calculators/technique-energy-breakdown.ts:259:  const clampedToMinimum = publishesEnergy && energyRaw < 1;
src/lib/calculators/technique-energy-breakdown.ts:274:    value: publishesEnergy ? formatEnergyNumber(totalEnergy) : String(formatEnergyStat(0)),
src/lib/calculators/power-composition.test.ts:9:  finalizePowerEnergy,
src/lib/calculators/power-composition.test.ts:150:    const expected = finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:222:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(shared) + extraSlow));
src/lib/calculators/power-composition.test.ts:459:    expect(res.energy).toBe(finalizePowerEnergy(res.structureEnergy, true));
src/lib/calculators/power-composition.test.ts:494:    expect(mixed.energy).toBe(finalizePowerEnergy(mixed.structureEnergy, true));
src/lib/calculators/power-composition.test.ts:586:      finalizePowerEnergy(sharedOnly + resolved.variants[0]!.energyRaw, true),
src/lib/calculators/power-composition.test.ts:917:    expect(ownRange.energy).toBe(finalizePowerEnergy(sharedOnly + partsEnergy + rangeEnergy, true));
src/lib/calculators/power-composition.test.ts:1082:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(base) - 2, true));
src/lib/calculators/power-composition.test.ts:1203:      finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1210:      finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1230:        finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1266:      finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1314:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(shared, db) + extra, true));
src/lib/calculators/power-composition.test.ts:1355:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(shared, db) + extra, true));
src/lib/calculators/power-composition.test.ts:1409:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(shared, db) + extra, true));
src/lib/calculators/power-composition.test.ts:1635:      finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1644:        finalizePowerEnergy((res.shared?.rawEnergy ?? 0) + res.variants[index]!.energyRaw),
src/lib/calculators/power-composition.test.ts:1652:    expect(light.energy).toBe(finalizePowerEnergy(light.energyRaw));
src/lib/calculators/power-composition.test.ts:1653:    expect(necrotic.energy).toBe(finalizePowerEnergy(necrotic.energyRaw));
src/lib/calculators/empowered-energy-breakdown.ts:7:import { energyFloorApplies, formatEnergyStat, type PowerEnergyAnalysis } from './power-calc';
src/lib/calculators/empowered-energy-breakdown.ts:85:  const publishesEnergy = energyFloorApplies(
src/lib/calculators/empowered-energy-breakdown.ts:90:    publishesEnergy && totalEnergy > 0 && !nearlyEqual(energyRaw, totalEnergy) && energyRaw > 0;
src/lib/calculators/empowered-energy-breakdown.ts:91:  const clampedToMinimum = publishesEnergy && energyRaw < 1;
src/lib/calculators/empowered-energy-breakdown.ts:106:    value: publishesEnergy ? formatEnergyNumber(totalEnergy) : String(formatEnergyStat(0)),
src/lib/calculators/technique-calc.ts:20:import { finalizePowerEnergy } from './power-calc';
src/lib/calculators/technique-calc.ts:220:  const totalEnergy = finalizePowerEnergy(energyRaw, hasPositiveEnergy);
src/lib/calculators/index.ts:41:  formatEnergyStat,
src/lib/calculators/power-energy-breakdown.ts:17:  energyFloorApplies,
src/lib/calculators/power-energy-breakdown.ts:18:  formatEnergyStat,
src/lib/calculators/power-energy-breakdown.ts:269:  const publishesEnergy = energyFloorApplies(hasPositiveEnergy, energyRaw);
src/lib/calculators/power-energy-breakdown.ts:271:    publishesEnergy && totalEnergy > 0 && !nearlyEqual(energyRaw, totalEnergy) && energyRaw > 0;
src/lib/calculators/power-energy-breakdown.ts:272:  const clampedToMinimum = publishesEnergy && energyRaw < 1;
src/lib/calculators/power-energy-breakdown.ts:287:    value: publishesEnergy ? formatEnergyNumber(totalEnergy) : String(formatEnergyStat(0)),
src/lib/calculators/power-calc.ts:156:export function energyFloorApplies(hasPositiveEnergy: boolean, raw: number): boolean {
src/lib/calculators/power-calc.ts:165:export function finalizePowerEnergy(raw: number, hasPositiveEnergy = false): number {
src/lib/calculators/power-calc.ts:166:  if (!energyFloorApplies(hasPositiveEnergy, raw)) return 0;
src/lib/calculators/power-calc.ts:171:export function formatEnergyStat(energy: number): string | number {
src/lib/calculators/power-calc.ts:244:  const totalEnergy = finalizePowerEnergy(energyRaw, hasPositiveEnergy);
src/lib/calculators/empowered-technique-calc.ts:4:  energyFloorApplies,
src/lib/calculators/empowered-technique-calc.ts:5:  finalizePowerEnergy,
src/lib/calculators/empowered-technique-calc.ts:73:  const hasPositiveEnergy = energyFloorApplies(
src/lib/calculators/empowered-technique-calc.ts:79:    totalEnergy: finalizePowerEnergy(energyRaw, hasPositiveEnergy),
### rg -n "totals\.(energy|trainingPoints)" src
src/docs/ai/FEATURE_INDEX.md:2184:- `calculateEmpoweredTechniqueCosts` in `src/lib/calculators/empowered-technique-calc.ts`. It runs the power and technique cost functions, multiplies only the technique percentage-part product into the power raw energy, adds the full technique raw energy, then applies the same publish floor. Saved empowered rows are priced by `deriveEmpoweredTechniqueCostsFromSaved` in `empowered-saved-record.ts`: nested `power` / `technique` fields win, and a missing nested duration, technique parts, or weapon falls back to the top-level record. Technique damage uses `technique.additionalDamage` when that field is present, including an empty list. Top-level `damage` is technique damage only when `technique.additionalDamage` is absent, so the damage column `rowToItem` copies back from `bodyToColumnar` (`body.damage ?? power.damage`) is not a second technique damage. Duration is `power.duration` when that object is present, otherwise the top-level duration. That result goes through `buildEmpoweredTechniqueCostPayloads` (the same assembly the creator hook uses) and `calculateEmpoweredTechniqueCosts`. Library lists, sheet enrichment, and creature pickers read that energy and training points. They do not read `totals.energy` or `totals.trainingPoints`. New empowered saves omit `totals`.
### rg -n 'tp > 0|row\.tp \?\?|storedTp' src/lib/library src/components/character-sheet src/hooks/add-library-item src/app/\(main\)/library src/app/\(main\)/creature-creator
src/lib/library/official-technique-list.ts:112:        trainingPoints: row.tp > 0 ? row.tp : undefined,
src/lib/library/published-training-points.ts:107:  const priced = display.partChips.length > 0 || display.tp > 0;
src/lib/library/published-training-points.ts:140:  const priced = display.partChips.length > 0 || display.tp > 0;
src/hooks/add-library-item/build-empowered-selectable-item.ts:65:      trainingPoints: display.tp > 0 ? display.tp : undefined,
src/lib/library/part-display.ts:139:        tpCost: tp > 0 ? tp : undefined,
src/lib/library/part-display.ts:158:      tpCost: tp > 0 ? tp : undefined,
src/lib/library/official-power-list.ts:147:      { trainingPoints: row.tp > 0 ? row.tp : undefined },
src/components/character-sheet/library-entity-rows.tsx:184:  const storedTp = (item as Item & { tp?: number | undefined }).tp;
src/components/character-sheet/library-entity-rows.tsx:187:    (typeof storedTp === 'number' && storedTp > 0 ? Math.round(storedTp) : undefined);
src/components/character-sheet/library-entity-rows.tsx:462:          trainingPoints: display.tp > 0 ? display.tp : undefined,
src/components/character-sheet/library-entity-rows.tsx:529:    const storedTp =
src/components/character-sheet/library-entity-rows.tsx:531:    const totalTP = display.tp > 0 ? display.tp : storedTp;
src/lib/library/official-item-list.ts:259:      trainingPoints: row.tp > 0 ? row.tp : undefined,
src/app/(main)/creature-creator/creature-creator-training-spent.ts:154:function storedTpWithoutResolvableParts(armaments: CreatureArmament[]): number {
src/app/(main)/creature-creator/creature-creator-training-spent.ts:177:function storedTpWithoutParts(
src/app/(main)/creature-creator/creature-creator-training-spent.ts:247:    storedTpWithoutParts(active.powers, active.techniques, coveredPowerIds, coveredTechniqueIds) +
src/app/(main)/creature-creator/creature-creator-training-spent.ts:249:    storedTpWithoutResolvableParts([...buckets.weapons, ...buckets.armor, ...buckets.shields])
### rg -n 'POWER_CALC_SECTION_|actionPartNames' src
src/lib/calculators/power-calc.test.ts:22:  POWER_CALC_SECTION_BY_NAME,
src/lib/calculators/power-calc.test.ts:193:    expect(POWER_CALC_SECTION_BY_NAME[splitRow?.name ?? '']).toBe('damage');
src/lib/calculators/power-composition.ts:32:import { POWER_CALC_SECTION_BY_NAME } from './power-mechanic-constants';
src/lib/calculators/power-composition.ts:775:      POWER_CALC_SECTION_BY_NAME[name] === 'damage' &&
src/lib/calculators/power-mechanic-constants.ts:53:export const POWER_CALC_SECTION_IDS = [
src/lib/calculators/power-mechanic-constants.ts:64:export type PowerCalcSectionId = (typeof POWER_CALC_SECTION_IDS)[number];
src/lib/calculators/power-mechanic-constants.ts:66:export const POWER_CALC_SECTION_TITLES: Record<PowerCalcSectionId, string> = {
src/lib/calculators/power-mechanic-constants.ts:94:export const POWER_CALC_SECTION_BY_NAME: Record<string, PowerCalcSectionId> = {
src/lib/calculators/index.ts:22:  POWER_CALC_SECTION_BY_NAME,
src/lib/calculators/power-energy-breakdown.ts:10:  POWER_CALC_SECTION_IDS,
src/lib/calculators/power-energy-breakdown.ts:11:  POWER_CALC_SECTION_TITLES,
src/lib/calculators/power-energy-breakdown.ts:170:  for (const sectionId of POWER_CALC_SECTION_IDS) {
src/lib/calculators/power-energy-breakdown.ts:197:      title: `${titlePrefix}${POWER_CALC_SECTION_TITLES[sectionId as PowerCalcSectionId]}`,
src/lib/calculators/power-calc.ts:26:  POWER_CALC_SECTION_BY_NAME,
src/lib/calculators/power-calc.ts:140:  const byName = POWER_CALC_SECTION_BY_NAME[def.name];
src/app/(main)/empowered-technique-creator/empowered-technique-cost-derivation.ts:163:    const actionPartNames = ['Power Reaction', 'Power Quick or Free Action', 'Power Long Action'];
src/app/(main)/empowered-technique-creator/empowered-technique-cost-derivation.ts:196:    const actionParts = powerMechanicParts.filter((part) => actionPartNames.includes(part.name));
src/app/(main)/power-creator/power-creator-cost-derivation.ts:25:  POWER_CALC_SECTION_BY_NAME,
src/app/(main)/power-creator/power-creator-cost-derivation.ts:51:    const section = POWER_CALC_SECTION_BY_NAME[mp.name];
### rg -n 'mapPowerRows|mapTechniqueRows|empoweredLibraryRecordToFormState|computeEmpowered' src
src/lib/calculators/empowered-saved-record.test.ts:3:import { empoweredLibraryRecordToFormState } from '@/app/(main)/empowered-technique-creator/empowered-technique-bootstrap';
src/lib/calculators/empowered-saved-record.test.ts:103:    const form = empoweredLibraryRecordToFormState(legacy, powerParts, techniqueParts);
src/lib/calculators/empowered-saved-record.test.ts:200:    const form = empoweredLibraryRecordToFormState(loaded, powerParts, techniqueParts);
src/lib/calculators/empowered-cost-parity.test.ts:5:import { empoweredLibraryRecordToFormState } from '@/app/(main)/empowered-technique-creator/empowered-technique-bootstrap';
src/lib/calculators/empowered-cost-parity.test.ts:122:  const form = empoweredLibraryRecordToFormState(record, powers, techniques);
src/components/character-sheet/sheet-viewer-edits.test.ts:8:import { mapEquipmentRows, mapPowerRows, mapWeaponRows } from './library-entity-rows';
src/components/character-sheet/sheet-viewer-edits.test.ts:246:    const power = mapPowerRows(
src/lib/glr/glr-fact-catalog.test.ts:5:  mapPowerRows,
src/lib/glr/glr-fact-catalog.test.ts:463:      mapPowerRows(
src/components/character-sheet/use-library-section-rows.ts:22:  mapPowerRows,
src/components/character-sheet/use-library-section-rows.ts:23:  mapTechniqueRows,
src/components/character-sheet/use-library-section-rows.ts:267:    () => mapPowerRows(sortedInnatePowers, entityRowContext),
src/components/character-sheet/use-library-section-rows.ts:279:    () => mapPowerRows(sortedRegularPowers, entityRowContext),
src/components/character-sheet/use-library-section-rows.ts:283:    () => mapTechniqueRows(sortedTechniques, entityRowContext),
src/components/character-sheet/library-entity-rows.test.ts:8:  mapPowerRows,
src/components/character-sheet/library-entity-rows.test.ts:9:  mapTechniqueRows,
src/components/character-sheet/library-entity-rows.test.ts:32:describe('mapPowerRows / mapTechniqueRows — Energy is rightSlot only (TASK-502)', () => {
src/components/character-sheet/library-entity-rows.test.ts:43:    const row = defined(mapPowerRows(powers, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:60:    const row = defined(mapTechniqueRows(techniques, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:73:    const row = defined(mapPowerRows(powers, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:98:    const row = defined(mapPowerRows(powers, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:113:    const row = defined(mapPowerRows(powers, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:123:      mapPowerRows(powers, {
src/components/character-sheet/library-entity-rows.test.ts:138:      mapPowerRows(powers, {
src/components/character-sheet/library-entity-rows.test.ts:169:    const innate = defined(mapPowerRows([charm], ctx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:182:      mapPowerRows([{ ...charm, innate: false }], {
src/components/character-sheet/library-entity-rows.test.ts:199:    const row = defined(mapPowerRows(powers, { ...baseCtx, onUsePower: undefined })[0]);
src/components/character-sheet/library-entity-rows.tsx:314:export function mapPowerRows(
src/components/character-sheet/library-entity-rows.tsx:502:export function mapTechniqueRows(
src/app/(main)/technique-creator/technique-creator-parts-save.test.ts:9:import { empoweredLibraryRecordToFormState } from '../empowered-technique-creator/empowered-technique-bootstrap';
src/app/(main)/technique-creator/technique-creator-parts-save.test.ts:168:    const reloaded = empoweredLibraryRecordToFormState(
src/app/(main)/technique-creator/technique-creator-parts-save.test.ts:194:    const reloaded = empoweredLibraryRecordToFormState(
src/docs/ai/guide/02-components-and-lists.md:23:| Character sheet Powers/Techniques energy cost | **GridListRow** `rightSlot` spend `RollButton` + **`CHARACTER_SHEET_ENERGY_SPEND_ROW_CHROME`** (`rowChrome.rightSlotLabel: 'Energy'`) | Play lists: cost **only** on the far-right spend control under an **Energy** header — no static Energy value column in the middle (`mapPowerRows` / `mapTechniqueRows` + `CHARACTER_SHEET_TECHNIQUE_*`). Browse/creator/stat-block lists may keep an Energy column when there is no spend button. Do not pass noop `onUse*` handlers (omit them for view-only). |
src/app/(main)/empowered-technique-creator/empowered-technique-bootstrap.ts:258:export function empoweredLibraryRecordToFormState(
src/app/(main)/empowered-technique-creator/empowered-technique-bootstrap.ts:314:        empoweredLibraryRecordToFormState(match, powerParts, techniqueParts) ??
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.test.tsx:7:import { empoweredLibraryRecordToFormState } from './empowered-technique-bootstrap';
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.test.tsx:70:    const loaded = empoweredLibraryRecordToFormState(
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.ts:26:  empoweredLibraryRecordToFormState,
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.ts:312:      const next = empoweredLibraryRecordToFormState(doc, powerParts, techniqueParts);
### rg -n 'nextMechanicPartToAdd|addPowerMechanicPart' src/app
src/app/(main)/empowered-technique-creator/page.tsx:319:        onAddPowerMechanicPart={ws.addPowerMechanicPart}
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.ts:156:    addPowerMechanicPart,
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.ts:460:    addPowerMechanicPart,
src/app/(main)/empowered-technique-creator/empowered-technique-part-actions.ts:49:  const addPowerMechanicPart = useCallback(() => {
src/app/(main)/empowered-technique-creator/empowered-technique-part-actions.ts:162:    addPowerMechanicPart,
src/app/(main)/power-creator/power-creator-part-actions.ts:12:export function nextMechanicPartToAdd(
src/app/(main)/power-creator/power-creator-part-actions.ts:67:    const next = nextMechanicPartToAdd(mechanicPartsForList, selectedAdvancedParts);
src/app/(main)/power-creator/power-creator-part-actions.test.ts:4:import { nextMechanicPartToAdd } from './power-creator-part-actions';
src/app/(main)/power-creator/power-creator-part-actions.test.ts:38:    expect(nextMechanicPartToAdd(mechanicPartsForList, selected)?.id).toBe('2');
src/app/(main)/power-creator/power-creator-part-actions.test.ts:48:    expect(nextMechanicPartToAdd(mechanicPartsForList, selected)?.id).toBe('3');
src/app/(main)/power-creator/power-creator-part-actions.test.ts:58:    expect(nextMechanicPartToAdd(mechanicPartsForList, selected)).toBeUndefined();
### rg -n 'max=\{10\}|max=\{20\}' src/app/(main)/*creator*
src/app/(main)/empowered-technique-creator/empowered-technique-editor-technique-parts.tsx:113:            max={20}
src/app/(main)/empowered-technique-creator/empowered-technique-editor-power-config.tsx:48:            max={10}
src/app/(main)/empowered-technique-creator/empowered-technique-editor-power-config.tsx:77:                max={10}
src/app/(main)/empowered-technique-creator/empowered-technique-editor-power-damage.tsx:69:              max={20}
src/app/(main)/power-creator/power-creator-editor-power-damage.tsx:89:                    max={20}
src/app/(main)/item-creator/item-creator-editor-shield-panels.tsx:59:            max={10}
src/app/(main)/item-creator/item-creator-editor-shield-panels.tsx:111:                max={10}
src/app/(main)/power-creator/power-creator-editor-power-config.tsx:79:              max={10}
src/app/(main)/power-creator/power-creator-editor-power-config.tsx:132:                  max={10}
src/app/(main)/technique-creator/technique-creator-editor.tsx:303:            max={20}
src/app/(main)/item-creator/item-creator-editor-armor.tsx:71:            max={10}
src/app/(main)/item-creator/item-creator-editor-weapon-shield.tsx:172:              max={10}
```

### PR head @ `b92d7018`

```
=== REV: b92d7018 ===
### rg -n 'energyFloorApplies|finalizePowerEnergy|formatEnergyStat|publishesEnergy' src/lib/calculators
src/lib/calculators/technique-creator-section-costs.ts:6:import { finalizePowerEnergy } from './power-calc';
src/lib/calculators/technique-creator-section-costs.ts:34:  const totalEnergy = finalizePowerEnergy(energyRaw);
src/lib/calculators/technique-creator-section-costs.ts:91:    totalEnergy: finalizePowerEnergy(energyRaw),
src/lib/calculators/power-calc.test.ts:12:  finalizePowerEnergy,
src/lib/calculators/power-calc.test.ts:13:  formatEnergyStat,
src/lib/calculators/power-calc.test.ts:642:describe('finalizePowerEnergy', () => {
src/lib/calculators/power-calc.test.ts:643:  it('formatEnergyStat never returns an energy dash', () => {
src/lib/calculators/power-calc.test.ts:644:    expect(formatEnergyStat(0)).toBe(0);
src/lib/calculators/power-calc.test.ts:645:    expect(formatEnergyStat(1)).toBe(1);
src/lib/calculators/power-calc.test.ts:649:    expect(finalizePowerEnergy(0)).toBe(1);
src/lib/calculators/power-calc.test.ts:650:    expect(finalizePowerEnergy(-30)).toBe(1);
src/lib/calculators/power-calc.test.ts:651:    expect(finalizePowerEnergy(0.1)).toBe(1);
src/lib/calculators/power-calc.test.ts:652:    expect(finalizePowerEnergy(8.25)).toBe(9);
src/lib/calculators/power-calc.test.ts:709:    expect(formatEnergyStat(energy)).toBe(1);
src/lib/calculators/power-calc.test.ts:799:    expect(formatEnergyStat(reduced.totalEnergy)).toBe(1);
src/lib/calculators/power-composition.ts:23:  finalizePowerEnergy,
src/lib/calculators/power-composition.ts:555:  return finalizePowerEnergy(raw);
src/lib/calculators/technique-energy-breakdown.ts:10:import { finalizePowerEnergy } from './power-calc';
src/lib/calculators/technique-energy-breakdown.ts:171:  const totalEnergy = finalizePowerEnergy(energyRaw);
src/lib/calculators/power-composition.test.ts:9:  finalizePowerEnergy,
src/lib/calculators/power-composition.test.ts:150:    const expected = finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:222:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(shared) + extraSlow));
src/lib/calculators/power-composition.test.ts:459:    expect(res.energy).toBe(finalizePowerEnergy(res.structureEnergy));
src/lib/calculators/power-composition.test.ts:494:    expect(mixed.energy).toBe(finalizePowerEnergy(mixed.structureEnergy));
src/lib/calculators/power-composition.test.ts:585:    expect(resolved.energy).toBe(finalizePowerEnergy(sharedOnly + resolved.variants[0]!.energyRaw));
src/lib/calculators/power-composition.test.ts:915:    expect(ownRange.energy).toBe(finalizePowerEnergy(sharedOnly + partsEnergy + rangeEnergy));
src/lib/calculators/power-composition.test.ts:1080:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(base) - 2));
src/lib/calculators/power-composition.test.ts:1201:      finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1207:      finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1226:        finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1262:      finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1309:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(shared, db) + extra));
src/lib/calculators/power-composition.test.ts:1350:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(shared, db) + extra));
src/lib/calculators/power-composition.test.ts:1404:    expect(res.energy).toBe(finalizePowerEnergy(rawEnergy(shared, db) + extra));
src/lib/calculators/power-composition.test.ts:1630:      finalizePowerEnergy(
src/lib/calculators/power-composition.test.ts:1638:        finalizePowerEnergy((res.shared?.rawEnergy ?? 0) + res.variants[index]!.energyRaw),
src/lib/calculators/power-composition.test.ts:1646:    expect(light.energy).toBe(finalizePowerEnergy(light.energyRaw));
src/lib/calculators/power-composition.test.ts:1647:    expect(necrotic.energy).toBe(finalizePowerEnergy(necrotic.energyRaw));
src/lib/calculators/empowered-technique-calc.ts:2:import { calculatePowerCosts, finalizePowerEnergy, type PowerPartPayload } from './power-calc';
src/lib/calculators/empowered-technique-calc.ts:68:    totalEnergy: finalizePowerEnergy(energyRaw),
src/lib/calculators/technique-calc.ts:20:import { finalizePowerEnergy } from './power-calc';
src/lib/calculators/technique-calc.ts:220:  const totalEnergy = finalizePowerEnergy(energyRaw);
src/lib/calculators/index.ts:41:  formatEnergyStat,
src/lib/calculators/power-calc.ts:155:export function finalizePowerEnergy(raw: number): number {
src/lib/calculators/power-calc.ts:159:/** Sidebar / column energy after finalizePowerEnergy. */
src/lib/calculators/power-calc.ts:160:export function formatEnergyStat(energy: number): number {
src/lib/calculators/power-calc.ts:233:  const totalEnergy = finalizePowerEnergy(energyRaw);
### rg -n "totals\.(energy|trainingPoints)" src
src/docs/ai/FEATURE_INDEX.md:2184:- `calculateEmpoweredTechniqueCosts` in `src/lib/calculators/empowered-technique-calc.ts`. It runs the power and technique cost functions, multiplies only the technique percentage-part product into the power raw energy, adds the full technique raw energy, then applies the same publish floor. Saved empowered rows are priced by `deriveEmpoweredTechniqueCostsFromSaved` in `empowered-saved-record.ts`: nested `power` / `technique` fields win, and a missing nested duration, technique parts, or weapon falls back to the top-level record. Technique damage uses `technique.additionalDamage` when that field is present, including an empty list. Top-level `damage` is technique damage only when `technique.additionalDamage` is absent, so the damage column `rowToItem` copies back from `bodyToColumnar` (`body.damage ?? power.damage`) is not a second technique damage. Duration is `power.duration` when that object is present, otherwise the top-level duration. That result goes through `buildEmpoweredTechniqueCostPayloads` (the same assembly the creator hook uses) and `calculateEmpoweredTechniqueCosts`. Library lists, sheet enrichment, and creature pickers read that energy and training points. They do not read `totals.energy` or `totals.trainingPoints`. New empowered saves omit `totals`.
### rg -n 'tp > 0|row\.tp \?\?|storedTp' src/lib/library src/components/character-sheet src/hooks/add-library-item src/app/\(main\)/library src/app/\(main\)/creature-creator
src/lib/library/part-display.ts:139:        tpCost: tp > 0 ? tp : undefined,
src/lib/library/part-display.ts:158:      tpCost: tp > 0 ? tp : undefined,
src/lib/library/official-item-list.ts:259:      trainingPoints: row.tp > 0 ? row.tp : undefined,
src/lib/library/published-training-points.ts:107:  const priced = display.partChips.length > 0 || display.tp > 0;
src/lib/library/published-training-points.ts:140:  const priced = display.partChips.length > 0 || display.tp > 0;
src/components/character-sheet/library-entity-rows.tsx:184:  const storedTp = (item as Item & { tp?: number | undefined }).tp;
src/components/character-sheet/library-entity-rows.tsx:187:    (typeof storedTp === 'number' && storedTp > 0 ? Math.round(storedTp) : undefined);
src/app/(main)/creature-creator/creature-creator-training-spent.ts:154:function storedTpWithoutResolvableParts(armaments: CreatureArmament[]): number {
src/app/(main)/creature-creator/creature-creator-training-spent.ts:177:function storedTpWithoutParts(
src/app/(main)/creature-creator/creature-creator-training-spent.ts:247:    storedTpWithoutParts(active.powers, active.techniques, coveredPowerIds, coveredTechniqueIds) +
src/app/(main)/creature-creator/creature-creator-training-spent.ts:249:    storedTpWithoutResolvableParts([...buckets.weapons, ...buckets.armor, ...buckets.shields])
### rg -n 'POWER_CALC_SECTION_|actionPartNames' src
src/lib/calculators/power-calc.test.ts:22:  POWER_CALC_SECTION_BY_NAME,
src/lib/calculators/power-calc.test.ts:193:    expect(POWER_CALC_SECTION_BY_NAME[splitRow?.name ?? '']).toBe('damage');
src/lib/calculators/power-composition.ts:31:import { POWER_CALC_SECTION_BY_NAME } from './power-mechanic-constants';
src/lib/calculators/power-composition.ts:763:      POWER_CALC_SECTION_BY_NAME[name] === 'damage' &&
src/lib/calculators/power-mechanic-constants.ts:53:export const POWER_CALC_SECTION_IDS = [
src/lib/calculators/power-mechanic-constants.ts:64:export type PowerCalcSectionId = (typeof POWER_CALC_SECTION_IDS)[number];
src/lib/calculators/power-mechanic-constants.ts:66:export const POWER_CALC_SECTION_TITLES: Record<PowerCalcSectionId, string> = {
src/lib/calculators/power-mechanic-constants.ts:94:export const POWER_CALC_SECTION_BY_NAME: Record<string, PowerCalcSectionId> = {
src/lib/calculators/index.ts:22:  POWER_CALC_SECTION_BY_NAME,
src/lib/calculators/power-energy-breakdown.ts:10:  POWER_CALC_SECTION_IDS,
src/lib/calculators/power-energy-breakdown.ts:11:  POWER_CALC_SECTION_TITLES,
src/lib/calculators/power-energy-breakdown.ts:168:  for (const sectionId of POWER_CALC_SECTION_IDS) {
src/lib/calculators/power-energy-breakdown.ts:195:      title: `${titlePrefix}${POWER_CALC_SECTION_TITLES[sectionId as PowerCalcSectionId]}`,
src/lib/calculators/power-calc.ts:26:  POWER_CALC_SECTION_BY_NAME,
src/lib/calculators/power-calc.ts:140:  const byName = POWER_CALC_SECTION_BY_NAME[def.name];
src/app/(main)/power-creator/power-creator-cost-derivation.ts:25:  POWER_CALC_SECTION_BY_NAME,
src/app/(main)/power-creator/power-creator-cost-derivation.ts:51:    const section = POWER_CALC_SECTION_BY_NAME[mp.name];
src/app/(main)/empowered-technique-creator/empowered-technique-cost-derivation.ts:163:    const actionPartNames = ['Power Reaction', 'Power Quick or Free Action', 'Power Long Action'];
src/app/(main)/empowered-technique-creator/empowered-technique-cost-derivation.ts:196:    const actionParts = powerMechanicParts.filter((part) => actionPartNames.includes(part.name));
### rg -n 'mapPowerRows|mapTechniqueRows|empoweredLibraryRecordToFormState|computeEmpowered' src
src/lib/calculators/empowered-saved-record.test.ts:3:import { empoweredLibraryRecordToFormState } from '@/app/(main)/empowered-technique-creator/empowered-technique-bootstrap';
src/lib/calculators/empowered-saved-record.test.ts:103:    const form = empoweredLibraryRecordToFormState(legacy, powerParts, techniqueParts);
src/lib/calculators/empowered-saved-record.test.ts:200:    const form = empoweredLibraryRecordToFormState(loaded, powerParts, techniqueParts);
src/lib/glr/glr-fact-catalog.test.ts:5:  mapPowerRows,
src/lib/glr/glr-fact-catalog.test.ts:463:      mapPowerRows(
src/components/character-sheet/sheet-viewer-edits.test.ts:8:import { mapEquipmentRows, mapPowerRows, mapWeaponRows } from './library-entity-rows';
src/components/character-sheet/sheet-viewer-edits.test.ts:246:    const power = mapPowerRows(
src/lib/calculators/empowered-cost-parity.test.ts:5:import { empoweredLibraryRecordToFormState } from '@/app/(main)/empowered-technique-creator/empowered-technique-bootstrap';
src/lib/calculators/empowered-cost-parity.test.ts:122:  const form = empoweredLibraryRecordToFormState(record, powers, techniques);
src/components/character-sheet/use-library-section-rows.ts:22:  mapPowerRows,
src/components/character-sheet/use-library-section-rows.ts:23:  mapTechniqueRows,
src/components/character-sheet/use-library-section-rows.ts:267:    () => mapPowerRows(sortedInnatePowers, entityRowContext),
src/components/character-sheet/use-library-section-rows.ts:279:    () => mapPowerRows(sortedRegularPowers, entityRowContext),
src/components/character-sheet/use-library-section-rows.ts:283:    () => mapTechniqueRows(sortedTechniques, entityRowContext),
src/components/character-sheet/library-entity-rows.tsx:314:export function mapPowerRows(
src/components/character-sheet/library-entity-rows.tsx:502:export function mapTechniqueRows(
src/components/character-sheet/library-entity-rows.test.ts:8:  mapPowerRows,
src/components/character-sheet/library-entity-rows.test.ts:9:  mapTechniqueRows,
src/components/character-sheet/library-entity-rows.test.ts:32:describe('mapPowerRows / mapTechniqueRows — Energy is rightSlot only (TASK-502)', () => {
src/components/character-sheet/library-entity-rows.test.ts:43:    const row = defined(mapPowerRows(powers, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:60:    const row = defined(mapTechniqueRows(techniques, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:73:    const row = defined(mapPowerRows(powers, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:98:    const row = defined(mapPowerRows(powers, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:113:    const row = defined(mapPowerRows(powers, baseCtx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:123:      mapPowerRows(powers, {
src/components/character-sheet/library-entity-rows.test.ts:138:      mapPowerRows(powers, {
src/components/character-sheet/library-entity-rows.test.ts:169:    const innate = defined(mapPowerRows([charm], ctx)[0]);
src/components/character-sheet/library-entity-rows.test.ts:182:      mapPowerRows([{ ...charm, innate: false }], {
src/components/character-sheet/library-entity-rows.test.ts:199:    const row = defined(mapPowerRows(powers, { ...baseCtx, onUsePower: undefined })[0]);
src/docs/ai/guide/02-components-and-lists.md:23:| Character sheet Powers/Techniques energy cost | **GridListRow** `rightSlot` spend `RollButton` + **`CHARACTER_SHEET_ENERGY_SPEND_ROW_CHROME`** (`rowChrome.rightSlotLabel: 'Energy'`) | Play lists: cost **only** on the far-right spend control under an **Energy** header — no static Energy value column in the middle (`mapPowerRows` / `mapTechniqueRows` + `CHARACTER_SHEET_TECHNIQUE_*`). Browse/creator/stat-block lists may keep an Energy column when there is no spend button. Do not pass noop `onUse*` handlers (omit them for view-only). |
src/app/(main)/technique-creator/technique-creator-parts-save.test.ts:9:import { empoweredLibraryRecordToFormState } from '../empowered-technique-creator/empowered-technique-bootstrap';
src/app/(main)/technique-creator/technique-creator-parts-save.test.ts:168:    const reloaded = empoweredLibraryRecordToFormState(
src/app/(main)/technique-creator/technique-creator-parts-save.test.ts:194:    const reloaded = empoweredLibraryRecordToFormState(
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.test.tsx:7:import { empoweredLibraryRecordToFormState } from './empowered-technique-bootstrap';
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.test.tsx:70:    const loaded = empoweredLibraryRecordToFormState(
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.ts:26:  empoweredLibraryRecordToFormState,
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.ts:312:      const next = empoweredLibraryRecordToFormState(doc, powerParts, techniqueParts);
src/app/(main)/empowered-technique-creator/empowered-technique-bootstrap.ts:258:export function empoweredLibraryRecordToFormState(
src/app/(main)/empowered-technique-creator/empowered-technique-bootstrap.ts:314:        empoweredLibraryRecordToFormState(match, powerParts, techniqueParts) ??
### rg -n 'nextMechanicPartToAdd|addPowerMechanicPart' src/app
src/app/(main)/power-creator/power-creator-part-actions.ts:12:export function nextMechanicPartToAdd(
src/app/(main)/power-creator/power-creator-part-actions.ts:67:    const next = nextMechanicPartToAdd(mechanicPartsForList, selectedAdvancedParts);
src/app/(main)/power-creator/power-creator-part-actions.test.ts:4:import { nextMechanicPartToAdd } from './power-creator-part-actions';
src/app/(main)/power-creator/power-creator-part-actions.test.ts:38:    expect(nextMechanicPartToAdd(mechanicPartsForList, selected)?.id).toBe('2');
src/app/(main)/power-creator/power-creator-part-actions.test.ts:48:    expect(nextMechanicPartToAdd(mechanicPartsForList, selected)?.id).toBe('3');
src/app/(main)/power-creator/power-creator-part-actions.test.ts:58:    expect(nextMechanicPartToAdd(mechanicPartsForList, selected)).toBeUndefined();
src/app/(main)/empowered-technique-creator/page.tsx:319:        onAddPowerMechanicPart={ws.addPowerMechanicPart}
src/app/(main)/empowered-technique-creator/empowered-technique-part-actions.ts:49:  const addPowerMechanicPart = useCallback(() => {
src/app/(main)/empowered-technique-creator/empowered-technique-part-actions.ts:162:    addPowerMechanicPart,
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.ts:156:    addPowerMechanicPart,
src/app/(main)/empowered-technique-creator/use-empowered-technique-creator-workspace.ts:460:    addPowerMechanicPart,
### rg -n 'max=\{10\}|max=\{20\}' src/app/(main)/*creator*
src/app/(main)/empowered-technique-creator/empowered-technique-editor-technique-parts.tsx:113:            max={20}
src/app/(main)/empowered-technique-creator/empowered-technique-editor-power-config.tsx:48:            max={10}
src/app/(main)/empowered-technique-creator/empowered-technique-editor-power-config.tsx:77:                max={10}
src/app/(main)/item-creator/item-creator-editor-shield-panels.tsx:59:            max={10}
src/app/(main)/item-creator/item-creator-editor-shield-panels.tsx:111:                max={10}
src/app/(main)/power-creator/power-creator-editor-power-damage.tsx:89:                    max={20}
src/app/(main)/item-creator/item-creator-editor-weapon-shield.tsx:172:              max={10}
src/app/(main)/power-creator/power-creator-editor-power-config.tsx:79:              max={10}
src/app/(main)/power-creator/power-creator-editor-power-config.tsx:132:                  max={10}
src/app/(main)/technique-creator/technique-creator-editor.tsx:303:            max={20}
src/app/(main)/item-creator/item-creator-editor-armor.tsx:71:            max={10}
src/app/(main)/empowered-technique-creator/empowered-technique-editor-power-damage.tsx:69:              max={20}
```

### Remaining grep hits (out of scope — plan §1 / PR A paragraph)

| Hit | Why out of scope |
|-----|------------------|
| `part-display.ts:139,158` `tp > 0` | Plan: not Codex/part compact layouts (§1 PR A removes, `part-display.ts` excluded). |
| `published-training-points.ts:107,140` `display.tp > 0` | “priced” helper for publish badges, not power/technique/empowered **cost columns**. |
| `official-item-list.ts:259` | Equipment/items list, not power/technique/empowered TP cost row (plan TP table). |
| `library-entity-rows.tsx:184-187` `storedTp` | Item-row TP pricing, not sheet power/technique GLR `trainingPoints` (we use `display.tp` at :528,:462). |
| `creature-creator-training-spent.ts` `storedTp*` | Creature training-spent accounting, not loadout EN/TP cost columns (plan `creature-creator-editor-loadout-sections` path). |
| `totals.(energy|trainingPoints)` in `FEATURE_INDEX.md:2184` | Documentation of PR B behavior only; no runtime reads in this diff. |
| `POWER_CALC_SECTION_*` / `actionPartNames` hits | PR C section-table unification (plan §2 rows C1). |
| `mapPowerRows` / `empoweredLibraryRecordToFormState` grep hits | PR B saved-record loader + tests; unchanged ownership in PR A. |
| `nextMechanicPartToAdd` / `addPowerMechanicPart` | PR C #451 mechanic add (plan §2 C2). |
| `max={10}` / `max={20}` creator grep | PR C stepper caps (plan §2 C2). |



## Mutation / fail-if-reverted / master-under-new-test

Full vitest output from each one-fix revert and each master-source-under-new-test run:

```
========== MUTATION: finalize ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/calculators/power-calc.test.ts (19 tests | 1 failed | 18 skipped) 11ms
     × always publishes max(1, ceil(raw)) (Kadin, Dec 3, 2026) 9ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/calculators/power-calc.test.ts > finalizePowerEnergy > always publishes max(1, ceil(raw)) (Kadin, Dec 3, 2026)
AssertionError: expected +0 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 0

 ❯ src/lib/calculators/power-calc.test.ts:649:36
    647|
    648|   it('always publishes max(1, ceil(raw)) (Kadin, Dec 3, 2026)', () => {
    649|     expect(finalizePowerEnergy(0)).toBe(1);
       |                                    ^
    650|     expect(finalizePowerEnergy(-30)).toBe(1);
    651|     expect(finalizePowerEnergy(0.1)).toBe(1);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 18 skipped (19)
   Start at  19:41:32
   Duration  778ms (transform 349ms, setup 100ms, import 384ms, tests 11ms, environment 0ms)


========== MUTATION: formatEnergyStat dash ==========


========== MUTATION: grid ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test


 Test Files  1 passed (1)
      Tests  1 passed | 11 skipped (12)
   Start at  19:41:38
   Duration  615ms (transform 203ms, setup 108ms, import 217ms, tests 3ms, environment 0ms)


========== MUTATION: otl ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts (7 tests | 1 failed | 6 skipped) 7ms
     × official technique browse TP column shows 0 6ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/library/task915-pr-a-cost-columns.test.ts > TASK-915 PR A cost column display (production paths) > official technique browse TP column shows 0
AssertionError: expected '-' to be +0 // Object.is equality

- Expected:
0

+ Received:
"-"

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts:83:29
     81|       (col) => col.key.trim().toLowerCase() === 'tp',
     82|     );
     83|     expect(tpColumn?.value).toBe(0);
       |                             ^
     84|   });
     85|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 6 skipped (7)
   Start at  19:41:40
   Duration  917ms (transform 467ms, setup 86ms, import 534ms, tests 7ms, environment 0ms)


========== MUTATION: opl ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts (7 tests | 1 failed | 6 skipped) 11ms
     × official power detail passes trainingPoints 0 into GLR 10ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/library/task915-pr-a-cost-columns.test.ts > TASK-915 PR A cost column display (production paths) > official power detail passes trainingPoints 0 into GLR
AssertionError: expected { trainingPoints: undefined } to match object { trainingPoints: +0 }

- Expected
+ Received

  {
-   "trainingPoints": 0,
+   "trainingPoints": undefined,
  }

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts:106:26
    104|     officialPowerDetailSections(row);
    105|     const glrCall = spy.mock.calls.find(([surface]) => surface === 'li…
    106|     expect(glrCall?.[1]).toMatchObject({ trainingPoints: 0 });
       |                          ^
    107|   });
    108|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 6 skipped (7)
   Start at  19:41:42
   Duration  1.81s (transform 417ms, setup 95ms, import 489ms, tests 11ms, environment 0ms)


========== MUTATION: guided ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts (7 tests | 1 failed | 6 skipped) 12ms
     × guided L2 passes trainingPoints 0 into GLR (not undefined) 11ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/library/task915-pr-a-cost-columns.test.ts > TASK-915 PR A cost column display (production paths) > guided L2 passes trainingPoints 0 into GLR (not undefined)
AssertionError: expected { category: undefined, …(2) } to match object { trainingPoints: +0 }
(2 matching properties omitted from actual)

- Expected
+ Received

  {
-   "trainingPoints": 0,
+   "trainingPoints": undefined,
  }

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts:61:26
     59|     });
     60|     const glrCall = spy.mock.calls.find(([surface]) => surface === 'gu…
     61|     expect(glrCall?.[1]).toMatchObject({ trainingPoints: 0 });
       |                          ^
     62|   });
     63|   it('official technique browse TP column shows 0', () => {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 6 skipped (7)
   Start at  19:41:45
   Duration  2.27s (transform 408ms, setup 91ms, import 470ms, tests 12ms, environment 0ms)


========== MUTATION: emp ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts (7 tests | 1 failed | 6 skipped) 9ms
     × empowered selectable item detail shows Training Points 0 7ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/library/task915-pr-a-cost-columns.test.ts > TASK-915 PR A cost column display (production paths) > empowered selectable item detail shows Training Points 0
AssertionError: expected 'No Attack' to match /training points\s+0/i

- Expected:
/training points\s+0/i

+ Received:
"No Attack"

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts:171:19
    169|       .flatMap((s) => (s.chips ?? []).map((c) => c.name))
    170|       .join(' ');
    171|     expect(chips).toMatch(/training points\s+0/i);
       |                   ^
    172|     expect(selectable.columns?.find((c) => c.key === 'Energy')?.value)…
    173|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 6 skipped (7)
   Start at  19:41:49
   Duration  849ms (transform 374ms, setup 91ms, import 435ms, tests 9ms, environment 0ms)


========== MUTATION: tech ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/calculators/technique-energy-breakdown.test.ts (2 tests | 1 failed | 1 skipped) 7ms
     × omits empty sections and shows 1 EN when No Attack is the only part 6ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/calculators/technique-energy-breakdown.test.ts > buildTechniqueAdvancedCalculationGroups > omits empty sections and shows 1 EN when No Attack is the only part
AssertionError: expected false to be true // Object.is equality

- Expected
+ Received

- true
+ false

 ❯ src/lib/calculators/technique-energy-breakdown.test.ts:107:86
    105|     const combined = groups.find((g) => g.title === 'Combined Energy');
    106|     expect(combined?.rows.some((r) => r.label === 'Cannot go below 1')…
    107|     expect(combined?.rows.some((r) => r.label === 'Energy Cost' && r.v…
       |                                                                                      ^
    108|   });
    109| });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 1 skipped (2)
   Start at  19:41:50
   Duration  561ms (transform 162ms, setup 87ms, import 166ms, tests 7ms, environment 0ms)


========== MUTATION: power ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test


 Test Files  1 skipped (1)
      Tests  8 skipped (8)
   Start at  19:41:52
   Duration  540ms (transform 174ms, setup 87ms, import 183ms, tests 0ms, environment 0ms)

DONE

========== MASTER UNDER NEW TEST: task915 cost columns + master calculators ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts (7 tests | 4 failed) 23ms
     × official technique browse TP column shows 0 5ms
     × official power detail passes trainingPoints 0 into GLR 1ms
     × guided powers L2 shows 1 EN / 0 TP for quick shell 3ms
     × empowered selectable item detail shows Training Points 0 3ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/library/task915-pr-a-cost-columns.test.ts > TASK-915 PR A cost column display (production paths) > official technique browse TP column shows 0
AssertionError: expected +0 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 0

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts:79:24
     77|
     78|     expect(row.tp).toBe(0);
     79|     expect(row.energy).toBe(1);
       |                        ^
     80|     const tpColumn = officialTechniqueRowColumns(row).find(
     81|       (col) => col.key.trim().toLowerCase() === 'tp',

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/4]⎯

 FAIL  src/lib/library/task915-pr-a-cost-columns.test.ts > TASK-915 PR A cost column display (production paths) > official power detail passes trainingPoints 0 into GLR
AssertionError: expected +0 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 0

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts:104:24
    102|
    103|     expect(row.tp).toBe(0);
    104|     expect(row.energy).toBe(1);
       |                        ^
    105|     officialPowerDetailSections(row);
    106|     const glrCall = spy.mock.calls.find(([surface]) => surface === 'li…

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/4]⎯

 FAIL  src/lib/library/task915-pr-a-cost-columns.test.ts > TASK-915 PR A cost column display (production paths) > guided powers L2 shows 1 EN / 0 TP for quick shell
AssertionError: expected { kind: 'powers', energy: +0, …(1) } to match object { tpCost: +0, energy: 1 }
(1 matching property omitted from actual)

- Expected
+ Received

  {
-   "energy": 1,
+   "energy": 0,
    "tpCost": 0,
  }

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts:151:22
    149|     })[0]!;
    150|     expect(l2?.totalCost).toBe(0);
    151|     expect(l2?.data).toMatchObject({ tpCost: 0, energy: 1 });
       |                      ^
    152|   });
    153|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/4]⎯

 FAIL  src/lib/library/task915-pr-a-cost-columns.test.ts > TASK-915 PR A cost column display (production paths) > empowered selectable item detail shows Training Points 0
AssertionError: expected '—' to be '1' // Object.is equality

Expected: "1"
Received: "—"

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts:173:72
    171|       .join(' ');
    172|     expect(chips).toMatch(/training points\s+0/i);
    173|     expect(selectable.columns?.find((c) => c.key === 'Energy')?.value)…
       |                                                                        ^
    174|   });
    175|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/4]⎯


 Test Files  1 failed (1)
      Tests  4 failed | 3 passed (7)
   Start at  19:42:53
   Duration  753ms (transform 364ms, setup 110ms, import 420ms, tests 23ms, environment 0ms)


========== MASTER UNDER NEW TEST: power-calc min-1 suite on master power-calc ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/calculators/power-calc.test.ts (19 tests | 1 failed | 18 skipped) 8ms
     × always publishes max(1, ceil(raw)) (Kadin, Dec 3, 2026) 6ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/calculators/power-calc.test.ts > finalizePowerEnergy > always publishes max(1, ceil(raw)) (Kadin, Dec 3, 2026)
AssertionError: expected +0 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 0

 ❯ src/lib/calculators/power-calc.test.ts:649:36
    647|
    648|   it('always publishes max(1, ceil(raw)) (Kadin, Dec 3, 2026)', () => {
    649|     expect(finalizePowerEnergy(0)).toBe(1);
       |                                    ^
    650|     expect(finalizePowerEnergy(-30)).toBe(1);
    651|     expect(finalizePowerEnergy(0.1)).toBe(1);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 18 skipped (19)
   Start at  19:42:54
   Duration  1.54s (transform 247ms, setup 87ms, import 267ms, tests 8ms, environment 0ms)


========== MASTER UNDER NEW TEST: grid-list master energy dash ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/components/patterns/list/grid-list-row-columns.test.ts (12 tests | 1 failed | 11 skipped) 6ms
     × keeps Energy 0 visible and keeps Damage only when the column asks to stay 5ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/patterns/list/grid-list-row-columns.test.ts > columnHasDisplayValue / mobile expand facts (TASK-868 / TASK-909) > keeps Energy 0 visible and keeps Damage only when the column asks to stay
AssertionError: expected true to be false // Object.is equality

- Expected
+ Received

- false
+ true

 ❯ src/components/patterns/list/grid-list-row-columns.test.ts:62:66
     60|   it('keeps Energy 0 visible and keeps Damage only when the column ask…
     61|     expect(columnHasDisplayValue({ key: 'energy', value: 0 })).toBe(tr…
     62|     expect(columnHasDisplayValue({ key: 'energy', value: '—' })).toBe(…
       |                                                                  ^
     63|     expect(columnHasDisplayValue({ key: 'area', value: '—' })).toBe(fa…
     64|     const statBlock = [

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 11 skipped (12)
   Start at  19:42:57
   Duration  881ms (transform 115ms, setup 87ms, import 121ms, tests 6ms, environment 0ms)


========== MASTER UNDER NEW TEST: innate 1 EN on master power-calc ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/components/character-sheet/library-entity-rows.test.ts (11 tests | 1 failed | 10 skipped) 8ms
     × a partless innate power shows a 1 EN innate mark (no dash spend control) 7ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/character-sheet/library-entity-rows.test.ts > mapPowerRows / mapTechniqueRows — Energy is rightSlot only (TASK-502) > a partless innate power shows a 1 EN innate mark (no dash spend control)
AssertionError: expected 'No energy cost' to match /Innate.*1 Energy/

- Expected:
/Innate.*1 Energy/

+ Received:
"No energy cost"

 ❯ src/components/character-sheet/library-entity-rows.test.ts:75:41
     73|     const row = defined(mapPowerRows(powers, baseCtx)[0]);
     74|     const slot = row.rightSlot as { props?: { 'aria-label'?: string; c…
     75|     expect(slot?.props?.['aria-label']).toMatch(/Innate.*1 Energy/);
       |                                         ^
     76|     expect(slot?.props?.children).toBe(1);
     77|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 10 skipped (11)
   Start at  19:42:59
   Duration  2.92s (transform 1.27s, setup 88ms, import 1.72s, tests 8ms, environment 0ms)


========== MASTER UNDER NEW TEST: guided L2 master trainingPoints ==========

(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts (7 tests | 1 failed | 6 skipped) 11ms
     × guided L2 passes trainingPoints 0 into GLR (not undefined) 10ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/library/task915-pr-a-cost-columns.test.ts > TASK-915 PR A cost column display (production paths) > guided L2 passes trainingPoints 0 into GLR (not undefined)
AssertionError: expected { category: undefined, …(2) } to match object { trainingPoints: +0 }
(2 matching properties omitted from actual)

- Expected
+ Received

  {
-   "trainingPoints": 0,
+   "trainingPoints": undefined,
  }

 ❯ src/lib/library/task915-pr-a-cost-columns.test.ts:61:26
     59|     });
     60|     const glrCall = spy.mock.calls.find(([surface]) => surface === 'gu…
     61|     expect(glrCall?.[1]).toMatchObject({ trainingPoints: 0 });
       |                          ^
     62|   });
     63|   it('official technique browse TP column shows 0', () => {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 6 skipped (7)
   Start at  19:43:04
   Duration  693ms (transform 324ms, setup 89ms, import 380ms, tests 11ms, environment 0ms)


========== MUTATION: formatEnergyStat dash (corrected) ==========
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/calculators/power-calc.test.ts (19 tests | 1 failed | 18 skipped) 7ms
     × formatEnergyStat never returns an energy dash 5ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/calculators/power-calc.test.ts > finalizePowerEnergy > formatEnergyStat never returns an energy dash
AssertionError: expected '—' to be +0 // Object.is equality

- Expected:
0

+ Received:
"—"

 ❯ src/lib/calculators/power-calc.test.ts:644:33
    642| describe('finalizePowerEnergy', () => {
    643|   it('formatEnergyStat never returns an energy dash', () => {
    644|     expect(formatEnergyStat(0)).toBe(0);
       |                                 ^
    645|     expect(formatEnergyStat(1)).toBe(1);
    646|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 18 skipped (19)
   Start at  19:44:37
   Duration  836ms (transform 249ms, setup 86ms, import 270ms, tests 7ms, environment 0ms)


========== MUTATION: grid-list master isEnergyFact dash visible (corrected) ==========
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/components/patterns/list/grid-list-row-columns.test.ts (12 tests | 1 failed | 11 skipped) 6ms
     × keeps Energy 0 visible and keeps Damage only when the column asks to stay 5ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/patterns/list/grid-list-row-columns.test.ts > columnHasDisplayValue / mobile expand facts (TASK-868 / TASK-909) > keeps Energy 0 visible and keeps Damage only when the column asks to stay
AssertionError: expected true to be false // Object.is equality

- Expected
+ Received

- false
+ true

 ❯ src/components/patterns/list/grid-list-row-columns.test.ts:62:66
     60|   it('keeps Energy 0 visible and keeps Damage only when the column ask…
     61|     expect(columnHasDisplayValue({ key: 'energy', value: 0 })).toBe(tr…
     62|     expect(columnHasDisplayValue({ key: 'energy', value: '—' })).toBe(…
       |                                                                  ^
     63|     expect(columnHasDisplayValue({ key: 'area', value: '—' })).toBe(fa…
     64|     const statBlock = [

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 11 skipped (12)
   Start at  19:44:39
   Duration  513ms (transform 118ms, setup 85ms, import 125ms, tests 6ms, environment 0ms)


========== MUTATION: power-energy-breakdown Energy Cost dash (corrected) ==========
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v4.1.12 /agent/repos/RealmsRPG-Test

 ❯ src/lib/calculators/power-energy-breakdown.test.ts (9 tests | 1 failed | 8 skipped) 6ms
     × shows 1 EN Energy Cost when no parts contribute positive raw energy 5ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/calculators/power-energy-breakdown.test.ts > buildPowerAdvancedCalculationGroups > shows 1 EN Energy Cost when no parts contribute positive raw energy
AssertionError: expected '—' to be '1' // Object.is equality

Expected: "1"
Received: "—"

 ❯ src/lib/calculators/power-energy-breakdown.test.ts:136:31
    134|     const energyCost = combined?.rows.find((r) => r.label === 'Energy …
    135|     expect(costs.totalEnergy).toBe(1);
    136|     expect(energyCost?.value).toBe('1');
       |                               ^
    137|   });
    138|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 8 skipped (9)
   Start at  19:44:41
   Duration  477ms (transform 171ms, setup 86ms, import 174ms, tests 6ms, environment 0ms)
```

## What players will notice

Every power, technique, and empowered technique list and creator cost column shows at least **1 EN** (never an energy dash), and **0 TP** appears as **0** in library, sheet GLR, guided, and creature loadout cost columns.

## Done when

- [x] `finalizePowerEnergy(0) === 1`
- [x] No energy dash in calculators or listed power/technique/empowered EN/TP cost UIs
- [x] Computed TP `0` visible in plan-listed TP cost columns
- [x] Docs: ADR/0029, FEATURE_INDEX EN prose, DECISIONS supersedes Nov 10 dash bullets
- [ ] Prod before/after EN/TP table (blocked on safe read export — see below)

### Prod impact table

**Not produced in this run.** This cloud environment has no `NEXT_PUBLIC_SUPABASE_URL` / anon read path configured (no service-role script committed). Same connector export as PR B is needed; Kadin can run and paste.


## Out of scope

- Section extraction, steppers, dice check (PR C)
- Codex admin, `part-display.ts`, equipment compact lists, creature stat-block TP chips, `trainingPointsFactChip` null-at-0
- `part-training-points.ts` Oct 6 rule

## Rollout matrix (database or API contract only)

n/a

## Test that fails on master

- `src/lib/library/task915-pr-a-cost-columns.test.ts` (master `power-calc` / list files under new tests — see mutation log)
- `power-calc.test.ts` universal 1 EN + `formatEnergyStat never returns an energy dash`
- `grid-list-row-columns.test.ts` energy `0` visible, energy `—` hidden
- `technique-energy-breakdown.test.ts` / `power-energy-breakdown.test.ts` Energy Cost `1` (not `—`) for empty/minimal parts
- `library-entity-rows.test.ts` partless innate **1 EN** mark
- Updated suites from first PR A commit (composition, creator empty-energy, empowered calc, etc.)

## Risk by path

- Risk: **high-risk** — `src/lib/calculators` game-rule publish + library/sheet TP/EN display
- [ ] Label `high-risk` applied when the tier is high
- CI / workflow changes: none
- Kadin product OK: recorded on task (EN rule, Dec 3)

## Stack / merge order

- [x] After PR B (#633, merged). No stack-order block expected.

## Critic gate

- PR head SHA for merge: `b92d7018`
- App check: pending

## For Kadin (plain language)

Powers, techniques, and empowered techniques always show at least 1 energy in cost columns (no dash), and zero training points show as 0 instead of blank or a dash.
