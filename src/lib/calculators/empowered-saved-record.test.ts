import { describe, expect, it } from 'vitest';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { empoweredLibraryRecordToFormState } from '@/app/(main)/empowered-technique-creator/empowered-technique-bootstrap';
import { buildEmpoweredTechniqueSelectableItems } from '@/app/(main)/creature-creator/creature-creator-library-selectables';
import { buildEmpoweredPowerSelectableItem } from '@/hooks/add-library-item/build-empowered-selectable-item';
import { PART_IDS } from '@/lib/id-constants';
import { enrichTechniques } from '@/lib/data-enrichment/enrich-techniques';
import { bodyToColumnar, rowToItem, toDbRow } from '@/lib/library-columnar';
import { buildOfficialTechniqueRows } from '@/lib/library/official-technique-list';
import type { LibraryTechnique } from '@/types/library';
import {
  buildEmpoweredTechniqueCostPayloads,
  buildEmpoweredTechniqueSavePayload,
  deriveEmpoweredTechniqueCostsFromSaved,
} from './empowered-saved-record';
import { calculateEmpoweredTechniqueCosts } from './empowered-technique-calc';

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

const powerParts: PowerPart[] = [
  powerPart({ id: '1', name: 'Spark', base_en: 4, base_tp: 1 }),
  powerPart({
    id: String(PART_IDS.DURATION_MINUTE),
    name: 'Duration (Minute)',
    mechanic: true,
    base_en: 6,
    base_tp: 1,
  }),
  powerPart({
    id: String(PART_IDS.MAGIC_DAMAGE),
    name: 'Magic Damage',
    mechanic: true,
    base_en: 3,
    base_tp: 1,
  }),
];
const techniqueParts: TechniquePart[] = [
  techniquePart({ id: '2', name: 'Strike', base_en: 3, base_tp: 2 }),
  techniquePart({
    id: String(PART_IDS.ADDITIONAL_DAMAGE),
    name: 'Additional Damage',
    mechanic: true,
    base_en: 2,
    op_1_en: 1,
  }),
];

const legacy = {
  id: 'legacy-1',
  name: 'Legacy Lance',
  description: 'Top-level fields',
  empoweredTechnique: true,
  actionType: 'basic',
  parts: [{ id: 2, name: 'Strike', op_1_lvl: 0, op_2_lvl: 0, op_3_lvl: 0 }],
  damage: [{ amount: 1, size: 6 }],
  duration: {
    type: 'minutes' as const,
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
    area: { type: 'none' as const, level: 1, applyDuration: false },
  },
  technique: { parts: [] },
};

describe('empowered saved record round-trip', () => {
  it('keeps legacy duration, parts, damage, and weapon on the real save payload and the same costs', () => {
    const form = empoweredLibraryRecordToFormState(legacy, powerParts, techniqueParts);
    expect(form).not.toBeNull();
    if (!form) return;

    const built = buildEmpoweredTechniqueCostPayloads({
      ...form,
      powerParts,
      techniqueParts,
    });
    const live = calculateEmpoweredTechniqueCosts({
      powerPartsPayload: built.powerPayload,
      techniquePartsPayload: built.techniquePayload,
      powerPartsDb: powerParts,
      techniquePartsDb: techniqueParts,
    });
    const saved = buildEmpoweredTechniqueSavePayload({
      ...form,
      powerMechanicParts: built.powerMechanicParts,
      techniqueDamageMechanicParts: built.techniqueDamageMechanicParts,
      attackModePowerPart: built.attackModePowerPart,
      attackModeTechniquePart: built.attackModeTechniquePart,
    });
    const data = saved.data;
    const power = data.power as {
      duration?: { type?: string };
      parts?: Array<{ id?: number; name?: string }>;
      addWeapon?: { id?: string; name?: string };
    };
    const technique = data.technique as {
      parts?: Array<{ id?: number; name?: string }>;
      additionalDamage?: Array<{ amount?: number; size?: number }>;
    };

    expect(data.totals).toBeUndefined();
    expect(power.duration?.type).toBe('minutes');
    expect(power.parts?.map((part) => part.id)).toEqual([1]);
    expect(technique.parts?.map((part) => part.id)).toEqual([2]);
    expect(technique.additionalDamage).toEqual([{ amount: 1, size: 6 }]);
    expect(power.addWeapon).toEqual({ id: 'w1', name: 'Spear' });

    const reread = deriveEmpoweredTechniqueCostsFromSaved(data, powerParts, techniqueParts);
    expect(reread.totalEnergy).toBe(live.totalEnergy);
    expect(reread.totalTP).toBe(live.totalTP);
    expect(reread.totalEnergy).toBeGreaterThan(0);
  });
});

/** POST body → columnar row → GET item, same path as the library API. */
function loadEmpoweredColumn(body: Record<string, unknown>): Record<string, unknown> {
  const { scalars, payload } = bodyToColumnar('empowered-techniques', body);
  const dbRow = toDbRow({
    id: 'column-mirror',
    ...scalars,
    payload,
    created_at: '2026-05-16T00:00:00.000Z',
    updated_at: '2026-05-16T00:00:00.000Z',
  });
  return rowToItem('empowered-techniques', dbRow, 'official');
}

describe('promoted damage and duration columns', () => {
  const powerDamage = [{ amount: 1, size: 6, type: 'magic', applyDuration: false }];
  const nestedDuration = {
    type: 'minutes' as const,
    value: 1,
    applyDuration: false,
    focus: true,
    noHarm: false,
    endsOnActivation: false,
    sustain: 0,
  };
  const savedBody = {
    name: 'Column Mirror',
    description: 'Nested power damage only',
    empoweredTechnique: true,
    actionType: 'basic',
    isReaction: false,
    power: {
      parts: [{ id: 1, name: 'Spark', op_1_lvl: 0, op_2_lvl: 0, op_3_lvl: 0 }],
      mechanics: [],
      damage: powerDamage,
      range: { steps: 0 },
      area: { type: 'none', level: 1, applyDuration: false },
      duration: nestedDuration,
    },
    technique: { parts: [], additionalDamage: [] },
  };

  it('does not price the promoted power-damage column as technique damage', () => {
    const loaded = loadEmpoweredColumn(savedBody);
    const record = loaded as unknown as LibraryTechnique;
    expect(loaded.damage).toEqual(powerDamage);
    expect(loaded.duration).toMatchObject({ type: 'minutes', value: 1 });
    expect((loaded.duration as { focus?: boolean }).focus).toBeUndefined();

    const master = deriveEmpoweredTechniqueCostsFromSaved(savedBody, powerParts, techniqueParts);
    const loadedCosts = deriveEmpoweredTechniqueCostsFromSaved(loaded, powerParts, techniqueParts);
    const form = empoweredLibraryRecordToFormState(loaded, powerParts, techniqueParts);
    expect(form).not.toBeNull();
    if (!form) return;

    expect(form.techniqueDamage).toEqual({ amount: 0, size: 6 });
    expect(form.duration.focus).toBe(true);
    expect(form.powerDamages).toEqual(powerDamage);
    expect(loadedCosts.totalEnergy).toBe(master.totalEnergy);
    expect(loadedCosts.totalTP).toBe(master.totalTP);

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
    const source = (creature?.data as { sourceData?: { energy?: number; tp?: number } }).sourceData;
    const energyColumn = selectable.columns?.find((column) => column.key === 'Energy');

    expect(official?.energy).toBe(master.totalEnergy);
    expect(official?.tp).toBe(master.totalTP);
    expect(enriched?.cost).toBe(master.totalEnergy);
    expect(enriched?.tp).toBe(master.totalTP);
    expect(source?.energy).toBe(master.totalEnergy);
    expect(source?.tp).toBe(master.totalTP);
    expect(String(energyColumn?.value)).toBe(String(master.totalEnergy));

    const built = buildEmpoweredTechniqueCostPayloads({
      ...form,
      powerParts,
      techniqueParts,
    });
    const saved = buildEmpoweredTechniqueSavePayload({
      ...form,
      powerMechanicParts: built.powerMechanicParts,
      techniqueDamageMechanicParts: built.techniqueDamageMechanicParts,
      attackModePowerPart: built.attackModePowerPart,
      attackModeTechniquePart: built.attackModeTechniquePart,
    });
    const technique = saved.data.technique as { additionalDamage?: unknown[] };
    const power = saved.data.power as { duration?: { focus?: boolean }; damage?: unknown[] };
    expect(technique.additionalDamage).toEqual([]);
    expect(power.duration?.focus).toBe(true);
    expect(power.damage).toEqual(powerDamage);

    const resaved = loadEmpoweredColumn(saved.data);
    const resavedCosts = deriveEmpoweredTechniqueCostsFromSaved(
      resaved,
      powerParts,
      techniqueParts,
    );
    expect(resavedCosts.totalEnergy).toBe(master.totalEnergy);
    expect(resavedCosts.totalTP).toBe(master.totalTP);
    expect(master.totalEnergy).toBeGreaterThan(0);
    expect(master.totalTP).toBeGreaterThan(0);
  });

  it('still keeps a top-level damage that is not the power-damage column', () => {
    const loaded = loadEmpoweredColumn({
      name: 'Distinct Top Damage',
      empoweredTechnique: true,
      actionType: 'basic',
      damage: [{ amount: 1, size: 6 }],
      power: {
        parts: [],
        damage: [],
        range: { steps: 0 },
        area: { type: 'none', level: 1, applyDuration: false },
      },
      technique: { parts: [], additionalDamage: [] },
    });
    const form = empoweredLibraryRecordToFormState(loaded, powerParts, techniqueParts);
    expect(form?.techniqueDamage).toEqual({ amount: 1, size: 6 });
  });
});
