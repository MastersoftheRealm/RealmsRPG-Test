import { describe, expect, it } from 'vitest';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { empoweredLibraryRecordToFormState } from '@/app/(main)/empowered-technique-creator/empowered-technique-bootstrap';
import { PART_IDS } from '@/lib/id-constants';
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
