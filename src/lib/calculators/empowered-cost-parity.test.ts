import { describe, expect, it } from 'vitest';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { empoweredLibraryRecordToFormState } from '@/app/(main)/empowered-technique-creator/empowered-technique-bootstrap';
import { buildEmpoweredTechniqueSelectableItems } from '@/app/(main)/creature-creator/creature-creator-library-selectables';
import { buildEmpoweredPowerSelectableItem } from '@/hooks/add-library-item/build-empowered-selectable-item';
import { PART_IDS } from '@/lib/id-constants';
import { enrichTechniques } from '@/lib/data-enrichment/enrich-techniques';
import { buildOfficialTechniqueRows } from '@/lib/library/official-technique-list';
import type { LibraryTechnique } from '@/types/library';
import {
  calculateEmpoweredTechniqueCosts,
  type CalculateEmpoweredTechniqueCostsInput,
} from './empowered-technique-calc';
import { buildMechanicParts } from './mechanic-builder';
import { findByIdOrName } from '@/lib/id-constants';
import { pickCheaperEnPart, toEmpoweredAutoMechanicPart } from './empowered-overlap-parts';
import type { PowerPartPayload } from './power-calc';
import type { TechniquePartPayload } from './technique-calc';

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

function creatorCostsFromLoadedForm(record: LibraryTechnique) {
  const form = empoweredLibraryRecordToFormState(record, powerParts, techniqueParts);
  if (!form) throw new Error('expected an empowered form');

  const powerMechanicParts = buildMechanicParts({
    creatorType: 'power',
    partsDb: powerParts,
    action: { type: form.actionType, isReaction: form.isReaction },
    powerDamage: form.powerDamages.map((damage) => ({
      type: damage.type,
      diceAmount: damage.amount,
      dieSize: damage.size,
      applyDuration: damage.applyDuration ?? false,
    })),
    range: { steps: form.range.steps },
    area:
      form.area.type !== 'none'
        ? {
            type: form.area.type,
            level: form.area.level,
            applyDuration: form.area.applyDuration ?? false,
          }
        : undefined,
    duration:
      form.duration.type !== 'instant'
        ? {
            type: form.duration.type,
            value: form.duration.value,
            applyDuration: form.duration.applyDuration ?? false,
            focus: form.duration.focus,
            noHarm: form.duration.noHarm,
            endsOnActivation: form.duration.endsOnActivation,
            sustain: form.duration.sustain,
          }
        : undefined,
  });
  const techniqueDamageMechanicParts = buildMechanicParts({
    creatorType: 'technique',
    partsDb: techniqueParts,
    techniqueDamage:
      form.techniqueDamage.amount > 0
        ? { diceAmount: form.techniqueDamage.amount, dieSize: form.techniqueDamage.size }
        : undefined,
  });

  let attackModePowerPart: PowerPartPayload | null = null;
  let attackModeTechniquePart: ReturnType<typeof toEmpoweredAutoMechanicPart> | null = null;
  if (form.attackMode === 'weapon') {
    const powerWeapon = findByIdOrName(powerParts, {
      id: PART_IDS.ADD_WEAPON_TO_POWER,
      name: 'Add Weapon to Power',
    });
    const techniqueWeapon = findByIdOrName(techniqueParts, {
      id: PART_IDS.ADD_WEAPON_TO_TECHNIQUE,
      name: 'Add Weapon to Technique',
    });
    const picked = pickCheaperEnPart([
      powerWeapon ? { side: 'power' as const, part: powerWeapon } : null,
      techniqueWeapon ? { side: 'technique' as const, part: techniqueWeapon } : null,
    ]);
    if (picked) {
      const row = toEmpoweredAutoMechanicPart(picked.part);
      if (picked.side === 'power') attackModePowerPart = row;
      else attackModeTechniquePart = row;
    }
  } else if (form.attackMode === 'none') {
    const none = findByIdOrName(techniqueParts, { id: PART_IDS.NO_ATTACK, name: 'No Attack' });
    if (none?.mechanic) attackModeTechniquePart = toEmpoweredAutoMechanicPart(none);
  }

  const input: CalculateEmpoweredTechniqueCostsInput = {
    powerPartsPayload: [
      ...form.selectedPowerParts.map((selected) => ({
        part: selected.part,
        op_1_lvl: selected.op_1_lvl,
        op_2_lvl: selected.op_2_lvl,
        op_3_lvl: selected.op_3_lvl,
        applyDuration: selected.applyDuration,
      })),
      ...form.selectedPowerAdvancedParts.map((selected) => ({
        part: selected.part,
        op_1_lvl: selected.op_1_lvl,
        op_2_lvl: selected.op_2_lvl,
        op_3_lvl: selected.op_3_lvl,
        applyDuration: selected.applyDuration,
      })),
      ...powerMechanicParts,
      ...(attackModePowerPart ? [attackModePowerPart] : []),
    ],
    techniquePartsPayload: [
      ...form.selectedTechniqueParts.map(
        (selected): TechniquePartPayload => ({
          part: selected.part,
          id: Number(selected.part.id),
          name: selected.part.name,
          op_1_lvl: selected.op_1_lvl,
          op_2_lvl: selected.op_2_lvl,
          op_3_lvl: selected.op_3_lvl,
        }),
      ),
      ...techniqueDamageMechanicParts.map((part) => ({
        id: Number(part.id),
        name: part.name,
        op_1_lvl: part.op_1_lvl,
        op_2_lvl: part.op_2_lvl,
        op_3_lvl: part.op_3_lvl,
      })),
      ...(attackModeTechniquePart
        ? [
            {
              id: Number(attackModeTechniquePart.id),
              name: attackModeTechniquePart.name,
              op_1_lvl: attackModeTechniquePart.op_1_lvl,
              op_2_lvl: attackModeTechniquePart.op_2_lvl,
              op_3_lvl: attackModeTechniquePart.op_3_lvl,
            },
          ]
        : []),
    ],
    powerPartsDb: powerParts,
    techniquePartsDb: techniqueParts,
  };
  return { form, costs: calculateEmpoweredTechniqueCosts(input) };
}

describe('empowered legacy top-level fields — bootstrap and readers', () => {
  it('loads top-level duration, parts, damage, and weapon into the creator form', () => {
    const { form } = creatorCostsFromLoadedForm(legacyRow());
    expect(form.duration.type).toBe('minutes');
    expect(form.selectedTechniqueParts[0]?.part.id).toBe('2');
    expect(form.techniqueDamage).toEqual({ amount: 1, size: 6 });
    expect(form.attackMode).toBe('weapon');
    expect(form.addWeapon).toEqual({ id: 'w1', name: 'Spear' });
    expect(form.selectedPowerParts[0]?.part.id).toBe('1');
  });

  it('prices that row the same through bootstrap and each reader', () => {
    const record = legacyRow();
    const { costs } = creatorCostsFromLoadedForm(record);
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
    const plain = creatorCostsFromLoadedForm(legacyRow());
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
});
