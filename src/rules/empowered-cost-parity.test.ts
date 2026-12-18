/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { empoweredLibraryRecordToFormState } from '@/app/(main)/empowered-technique-creator/empowered-technique-bootstrap';
import { useEmpoweredTechniqueCostDerivation } from '@/app/(main)/empowered-technique-creator/empowered-technique-cost-derivation';
import { buildEmpoweredTechniqueSelectableItems } from '@/app/(main)/creature-creator/creature-creator-library-selectables';
import { buildEmpoweredPowerSelectableItem } from '@/hooks/add-library-item/build-empowered-selectable-item';
import { PART_IDS } from '@/lib/id-constants';
import { enrichCharacterData } from '@/lib/data-enrichment';
import { enrichTechniques } from '@/lib/data-enrichment/enrich-techniques';
import { buildOfficialTechniqueRows } from '@/lib/library/official-technique-list';
import type { Character } from '@/types';
import type { LibraryTechnique } from '@/types/library';
import type { AttackMode } from '@/lib/attack-mode';

function powerPart(partial: Partial<PowerPart> & Pick<PowerPart, 'id' | 'name'>): PowerPart {
  return {
    description: partial.name,
    category: 'Test',
    mechanic: false,
    base_en: 0,
    base_tp: 0,
    percentage: false,
    duration: false,
    ...partial,
  };
}

function techniquePart(
  partial: Partial<TechniquePart> & Pick<TechniquePart, 'id' | 'name'>,
): TechniquePart {
  return {
    description: partial.name,
    category: 'Test',
    mechanic: false,
    base_en: 0,
    base_tp: 0,
    percentage: false,
    ...partial,
  };
}

const spark = powerPart({ id: '1', name: 'Spark', base_en: 4, base_tp: 1 });
const durationMinute = powerPart({
  id: String(PART_IDS.DURATION_MINUTE),
  name: 'Duration (Minute)',
  mechanic: true,
  base_en: 6,
  base_tp: 1,
});
const strike = techniquePart({ id: '2', name: 'Strike', base_en: 3, base_tp: 2 });
const additionalDamage = techniquePart({
  id: String(PART_IDS.ADDITIONAL_DAMAGE),
  name: 'Additional Damage',
  mechanic: true,
  base_en: 2,
  op_1_en: 1,
});
const noAttack = techniquePart({
  id: String(PART_IDS.NO_ATTACK),
  name: 'No Attack',
  mechanic: true,
  base_en: -2,
});

const powerParts = [spark, durationMinute];
const techniqueParts = [strike, additionalDamage, noAttack];

/** Legacy row: duration, technique parts, damage, and weapon live only at the top level. */
function legacyRow(totals?: { energy: number; trainingPoints: number }): LibraryTechnique {
  return {
    id: 'legacy-1',
    docId: 'legacy-1',
    name: 'Legacy Lance',
    description: 'Top-level duration, parts, damage, and weapon',
    empoweredTechnique: true,
    actionType: 'basic',
    parts: [{ id: 2, name: 'Strike', op_1_lvl: 0, op_2_lvl: 0, op_3_lvl: 0 }],
    damage: [{ amount: 1, size: 6 }],
    duration: {
      type: 'minutes',
      value: 1,
      applyDuration: false,
      focus: false,
      noHarm: false,
      endsOnActivation: false,
      sustain: 0,
    },
    weapon: { id: 'w1', name: 'Spear' },
    power: {
      parts: [{ id: 1, name: 'Spark', op_1_lvl: 0, op_2_lvl: 0, op_3_lvl: 0 }],
      mechanics: [],
      damage: [],
      range: { steps: 0 },
      area: { type: 'none', level: 1, applyDuration: false },
    },
    technique: { parts: [] },
    ...(totals ? { totals } : {}),
  } as LibraryTechnique;
}

/**
 * Hand total for `legacyRow()`, not a second copy of the payload builder.
 * Spark 4 EN / 1 TP. Duration (Minute) at 1 minute is option level 0: 6 EN / 1 TP.
 * Strike 3 EN / 2 TP. Additional Damage 1d6 is option level floor((6−4)/2) = 1:
 * 2 + 1×1 = 3 EN / 0 TP. Weapon mode adds nothing because this fixture has no
 * Add Weapon part. 4+6+3+3 = 16 EN. 1+1+2 = 4 TP.
 */
const LEGACY_ENERGY = 16;
const LEGACY_TP = 4;
/** Same row with attack mode none: No Attack base_en −2. 16−2 = 14 EN. TP unchanged. */
const NO_ATTACK_ENERGY = 14;

function hookCosts(
  record: LibraryTechnique,
  attackMode?: AttackMode,
  codex?: { powerParts: PowerPart[]; techniqueParts: TechniquePart[] },
) {
  const powers = codex?.powerParts ?? powerParts;
  const techniques = codex?.techniqueParts ?? techniqueParts;
  const form = empoweredLibraryRecordToFormState(record, powers, techniques);
  if (!form) throw new Error('expected an empowered form');
  const { result } = renderHook(() =>
    useEmpoweredTechniqueCostDerivation({
      actionType: form.actionType,
      isReaction: form.isReaction,
      powerDamages: form.powerDamages,
      techniqueDamage: form.techniqueDamage,
      range: form.range,
      area: form.area,
      duration: form.duration,
      attackMode: attackMode ?? form.attackMode,
      selectedPowerParts: form.selectedPowerParts,
      selectedPowerAdvancedParts: form.selectedPowerAdvancedParts,
      selectedTechniqueParts: form.selectedTechniqueParts,
      powerParts: powers,
      techniqueParts: techniques,
    }),
  );
  return { form, costs: result.current.costs };
}

describe('empowered legacy top-level fields — bootstrap and readers', () => {
  it('loads top-level duration, parts, damage, and weapon into the creator form', () => {
    const { form } = hookCosts(legacyRow());
    expect(form.duration.type).toBe('minutes');
    expect(form.selectedTechniqueParts[0]?.part.id).toBe('2');
    expect(form.techniqueDamage).toEqual({ amount: 1, size: 6 });
    expect(form.attackMode).toBe('weapon');
    expect(form.addWeapon).toEqual({ id: 'w1', name: 'Spear' });
    expect(form.selectedPowerParts[0]?.part.id).toBe('1');
  });

  it('prices that row the same through bootstrap and each reader', () => {
    const record = legacyRow();
    const { costs } = hookCosts(record);
    expect(costs.totalEnergy).toBe(LEGACY_ENERGY);
    expect(costs.totalTP).toBe(LEGACY_TP);
    const official = buildOfficialTechniqueRows(
      [record],
      techniqueParts,
      'empowered',
      powerParts,
    )[0];
    const enriched = enrichTechniques(
      [{ id: record.id, name: record.name }],
      [record],
      techniqueParts,
      undefined,
      powerParts,
    )[0];
    const selectable = buildEmpoweredPowerSelectableItem(record, {
      powerPartsDb: powerParts,
      techniquePartsDb: techniqueParts,
    });
    const creature = buildEmpoweredTechniqueSelectableItems(
      [record],
      powerParts,
      techniqueParts,
    )[0];
    const source = (
      creature?.data as { sourceData?: { energy?: number; tp?: number; duration?: string } }
    ).sourceData;
    const energyColumn = selectable.columns?.find((column) => column.key === 'Energy');

    expect(official?.energy).toBe(costs.totalEnergy);
    expect(official?.tp).toBe(costs.totalTP);
    expect(enriched?.cost).toBe(costs.totalEnergy);
    expect(enriched?.tp).toBe(costs.totalTP);
    expect(source?.energy).toBe(costs.totalEnergy);
    expect(source?.tp).toBe(costs.totalTP);
    expect(source?.duration).toBe('minutes');
    expect(String(energyColumn?.value)).toBe(String(costs.totalEnergy));
    expect(costs.totalEnergy).toBeGreaterThan(0);
    expect(costs.totalTP).toBeGreaterThan(0);
  });

  it('does not prefer stored totals over the recomputed cost', () => {
    const plain = hookCosts(legacyRow());
    const stored = legacyRow({ energy: 999, trainingPoints: 888 });
    const official = buildOfficialTechniqueRows(
      [stored],
      techniqueParts,
      'empowered',
      powerParts,
    )[0];
    const enriched = enrichTechniques(
      [{ id: stored.id, name: stored.name }],
      [stored],
      techniqueParts,
      undefined,
      powerParts,
    )[0];
    const creature = buildEmpoweredTechniqueSelectableItems(
      [stored],
      powerParts,
      techniqueParts,
    )[0];
    const source = (creature?.data as { sourceData?: { energy?: number; tp?: number } }).sourceData;
    const selectable = buildEmpoweredPowerSelectableItem(stored, {
      powerPartsDb: powerParts,
      techniquePartsDb: techniqueParts,
    });
    const energyColumn = selectable.columns?.find((column) => column.key === 'Energy');

    expect(official?.energy).toBe(plain.costs.totalEnergy);
    expect(official?.tp).toBe(plain.costs.totalTP);
    expect(official?.energy).not.toBe(999);
    expect(official?.tp).not.toBe(888);
    expect(enriched?.cost).toBe(plain.costs.totalEnergy);
    expect(enriched?.tp).toBe(plain.costs.totalTP);
    expect(source?.energy).toBe(plain.costs.totalEnergy);
    expect(source?.tp).toBe(plain.costs.totalTP);
    expect(String(energyColumn?.value)).toBe(String(plain.costs.totalEnergy));
    expect(String(energyColumn?.value)).not.toBe('999');
  });

  it('prices Add Weapon to Power when weapon mode picks that part', () => {
    // Add Weapon to Power is the flat codex cost recorded in power-calc.test.ts:
    // 4.5 EN and 1 TP, option level 0. Add Weapon to Technique is 9 EN in this
    // fixture, so it is not the cheaper side and the hook selects
    // PART_IDS.ADD_WEAPON_TO_POWER. legacyRow without a weapon part is
    // Spark 4 + Duration (Minute) 6 + Strike 3 + Additional Damage (2 + 1×1) = 16 EN,
    // and 1 + 1 + 2 = 4 TP. 16 + 4.5 = 20.5, ceil once → 21 EN. TP 4 + 1 = 5.
    const addWeaponPower = powerPart({
      id: String(PART_IDS.ADD_WEAPON_TO_POWER),
      name: 'Add Weapon to Power',
      mechanic: true,
      base_en: 4.5,
      base_tp: 1,
    });
    const addWeaponTechnique = techniquePart({
      id: String(PART_IDS.ADD_WEAPON_TO_TECHNIQUE),
      name: 'Add Weapon to Technique',
      mechanic: true,
      base_en: 9,
    });
    const { costs } = hookCosts(legacyRow(), 'weapon', {
      powerParts: [...powerParts, addWeaponPower],
      techniqueParts: [...techniqueParts, addWeaponTechnique],
    });
    expect(costs.totalEnergy).toBe(21);
    expect(costs.totalTP).toBe(5);
  });

  it('prices the No Attack part when attack mode is none', () => {
    const { costs } = hookCosts(legacyRow(), 'none');
    expect(costs.totalEnergy).toBe(NO_ATTACK_ENERGY);
    expect(costs.totalTP).toBe(LEGACY_TP);
    expect(costs.totalEnergy).not.toBe(LEGACY_ENERGY);
  });

  it('passes power parts through character enrichment', () => {
    const record = legacyRow();
    const character = {
      techniques: [{ id: record.id, name: record.name }],
      equipment: {},
    } as unknown as Character;
    const enriched = enrichCharacterData(
      character,
      [],
      [record],
      [],
      undefined,
      powerParts,
      techniqueParts,
    );
    expect(enriched.techniques[0]?.cost).toBe(LEGACY_ENERGY);
    expect(enriched.techniques[0]?.tp).toBe(LEGACY_TP);
  });
});
