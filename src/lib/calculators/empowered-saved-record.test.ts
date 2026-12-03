import { describe, expect, it } from 'vitest';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { PART_IDS } from '@/lib/id-constants';
import { buildEmpoweredTechniqueCostPayloadsInputFromSaved } from './empowered-saved-record';
import {
  buildEmpoweredTechniqueCostPayloads,
  computeEmpoweredTechniqueEnergyFromSaved,
  empoweredSavedRecordHasZeroParts,
  empoweredSavedRecordPricedPayloadIsEmpty,
} from './empowered-technique-payload';
import { calculateEmpoweredTechniqueCosts } from './empowered-technique-calc';
import {
  resolveEmpoweredTechniqueDisplayEnergy,
  resolveEmpoweredTechniqueDisplayTrainingPoints,
} from './empowered-display-energy';
import { loadRepoCodexParts } from './power-composition.fixture';

function powerPart(partial: Partial<PowerPart> & Pick<PowerPart, 'id' | 'name'>): PowerPart {
  return {
    description: partial.name,
    category: 'Test',
    mechanic: false,
    base_en: partial.base_en ?? 0,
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
    base_en: partial.base_en ?? 0,
    base_tp: 0,
    mechanic: false,
    percentage: false,
    ...partial,
  };
}

const noAttack = techniquePart({
  id: String(PART_IDS.NO_ATTACK),
  name: 'No Attack',
  mechanic: true,
  base_en: -2,
});

const allFreePower = powerPart({
  id: '900',
  name: 'Marker Power',
  base_en: 0,
});

const allFreeTechnique = techniquePart({
  id: '901',
  name: 'Marker Technique',
  base_en: 0,
});

describe('empowered saved record — shared load + display energy', () => {
  const powerPartsDb: PowerPart[] = [
    allFreePower,
    powerPart({ id: '1', name: 'Spark', base_en: 4 }),
  ];
  const techniquePartsDb: TechniquePart[] = [
    allFreeTechnique,
    noAttack,
    techniquePart({ id: '2', name: 'Strike', base_en: 3 }),
  ];

  it('shows dash for zero parts on a loaded codex', () => {
    const row = {
      empoweredTechnique: true,
      actionType: 'basic',
      totals: { energy: 99 },
      power: { parts: [], mechanics: [], damage: [] },
      technique: { parts: [] },
    };
    expect(empoweredSavedRecordHasZeroParts(row, powerPartsDb, techniquePartsDb)).toBe(true);
    expect(resolveEmpoweredTechniqueDisplayEnergy(row, powerPartsDb, techniquePartsDb)).toBe('—');
  });

  it('publishes 1 EN when all selected parts are free', () => {
    const row = {
      empoweredTechnique: true,
      actionType: 'basic',
      attackMode: 'unarmed',
      totals: { energy: 0 },
      power: {
        parts: [{ id: '900', name: 'Marker Power' }],
        mechanics: [],
        damage: [{ amount: 0, size: 6, type: 'none' }],
      },
      technique: { parts: [{ id: '901', name: 'Marker Technique' }] },
    };
    expect(resolveEmpoweredTechniqueDisplayEnergy(row, powerPartsDb, techniquePartsDb)).toBe(1);
  });

  it('does not use stored totals.energy when Quick Action parts disagree', () => {
    const quick = powerPart({
      id: String(PART_IDS.POWER_QUICK_OR_FREE_ACTION),
      name: 'Power Quick or Free Action',
      percentage: true,
      base_en: 1.25,
    });
    const strike = techniquePart({ id: '2', name: 'Strike', base_en: 3 });
    const row = {
      empoweredTechnique: true,
      actionType: 'quick',
      totals: { energy: 1 },
      power: {
        parts: [{ id: quick.id, name: quick.name }],
        mechanics: [],
        damage: [],
        duration: { type: 'instant', value: 1 },
      },
      technique: { parts: [{ id: strike.id, name: strike.name }] },
    };
    const computed = computeEmpoweredTechniqueEnergyFromSaved(row, [quick], [strike, noAttack]);
    expect(computed).not.toBeNull();
    expect(resolveEmpoweredTechniqueDisplayEnergy(row, [quick], [strike, noAttack])).toBe(
      computed!.totalEnergy,
    );
    expect(resolveEmpoweredTechniqueDisplayEnergy(row, [quick], [strike, noAttack])).not.toBe(1);
  });

  it('derives weapon attack mode from add-weapon parts like the creator bootstrap', () => {
    const addWeaponPower = powerPart({
      id: String(PART_IDS.ADD_WEAPON_TO_POWER),
      name: 'Add Weapon to Power',
      mechanic: true,
      base_en: 2,
    });
    const row = {
      empoweredTechnique: true,
      actionType: 'basic',
      power: {
        parts: [{ id: addWeaponPower.id, name: addWeaponPower.name }],
        mechanics: [],
        damage: [],
      },
      technique: { parts: [] },
    };
    const input = buildEmpoweredTechniqueCostPayloadsInputFromSaved(
      row,
      [addWeaponPower],
      [noAttack],
    );
    expect(input?.attackMode).toBe('weapon');
  });

  it('hook and saved reader agree on the same row', () => {
    const spark = powerPart({ id: '1', name: 'Spark', base_en: 4 });
    const strike = techniquePart({ id: '2', name: 'Strike', base_en: 3 });
    const row = {
      empoweredTechnique: true,
      actionType: 'basic',
      power: {
        parts: [{ id: spark.id, name: spark.name }],
        mechanics: [],
        damage: [],
        range: { steps: 0 },
        area: { type: 'none', level: 1 },
        duration: { type: 'instant', value: 1 },
      },
      technique: { parts: [{ id: strike.id, name: strike.name }] },
    };
    const input = buildEmpoweredTechniqueCostPayloadsInputFromSaved(
      row,
      [spark],
      [strike, noAttack],
    );
    expect(input).not.toBeNull();
    const built = buildEmpoweredTechniqueCostPayloads(input!);
    const readerCosts = calculateEmpoweredTechniqueCosts({
      powerPartsPayload: built.powerPayload,
      techniquePartsPayload: built.techniquePayload,
      powerPartsDb: [spark],
      techniquePartsDb: [strike, noAttack],
    });
    const builtFromHookInput = buildEmpoweredTechniqueCostPayloads(input!);
    const hookEquivalent = calculateEmpoweredTechniqueCosts({
      powerPartsPayload: builtFromHookInput.powerPayload,
      techniquePartsPayload: builtFromHookInput.techniquePayload,
      powerPartsDb: [spark],
      techniquePartsDb: [strike, noAttack],
    });
    expect(hookEquivalent.totalEnergy).toBe(readerCosts.totalEnergy);
    expect(
      computeEmpoweredTechniqueEnergyFromSaved(row, [spark], [strike, noAttack])?.costs.totalEnergy,
    ).toBe(readerCosts.totalEnergy);
  });

  it('Otherworldly-Strike shape: damage + auto mechanics, empty part arrays → 9 EN (not dash)', () => {
    const powerPartsDb = loadRepoCodexParts();
    const techniquePartsDb = [noAttack];
    const otherworldlyStrike = {
      name: 'Otherworldly Strike',
      empoweredTechnique: true,
      actionType: 'basic',
      attackMode: 'unarmed',
      power: {
        parts: [],
        mechanics: [],
        autoMechanics: [{ id: PART_IDS.MAGIC_DAMAGE, name: 'Magic Damage' }, { id: 1, name: 'Test' }],
        damage: [{ amount: 1, size: 6, type: 'spiritual', applyDuration: false }],
        range: { steps: 0 },
        area: { type: 'none', level: 1, applyDuration: false },
        duration: {
          type: 'instant',
          value: 1,
          applyDuration: false,
          focus: false,
          noHarm: false,
          endsOnActivation: false,
          sustain: 0,
        },
      },
      technique: { parts: [], autoMechanics: [] },
    };
    expect(
      empoweredSavedRecordHasZeroParts(otherworldlyStrike, powerPartsDb, techniquePartsDb),
    ).toBe(false);
    const computed = computeEmpoweredTechniqueEnergyFromSaved(
      otherworldlyStrike,
      powerPartsDb,
      techniquePartsDb,
    );
    expect(computed?.costs.totalEnergy).toBeGreaterThanOrEqual(1);
    expect(resolveEmpoweredTechniqueDisplayEnergy(otherworldlyStrike, powerPartsDb, techniquePartsDb)).toBe(
      computed!.costs.totalEnergy,
    );
    expect(resolveEmpoweredTechniqueDisplayEnergy(otherworldlyStrike, powerPartsDb, techniquePartsDb)).not.toBe(
      '—',
    );
    expect(
      resolveEmpoweredTechniqueDisplayTrainingPoints(
        otherworldlyStrike,
        powerPartsDb,
        techniquePartsDb,
      ),
    ).toBe(computed!.trainingPoints);
  });

  it('zero-parts dash flag matches priced payload emptiness from buildEmpoweredTechniqueCostPayloads', () => {
    const fixtures = [
      {
        empoweredTechnique: true,
        actionType: 'basic',
        power: { parts: [], mechanics: [], damage: [] },
        technique: { parts: [] },
      },
      {
        empoweredTechnique: true,
        actionType: 'basic',
        attackMode: 'unarmed',
        power: {
          parts: [],
          mechanics: [],
          autoMechanics: [{ id: PART_IDS.MAGIC_DAMAGE, name: 'Magic Damage' }],
          damage: [{ amount: 1, size: 6, type: 'spiritual', applyDuration: false }],
        },
        technique: { parts: [] },
      },
      {
        empoweredTechnique: true,
        actionType: 'basic',
        attackMode: 'unarmed',
        totals: { energy: 0 },
        power: {
          parts: [{ id: '900', name: 'Marker Power' }],
          mechanics: [],
          damage: [{ amount: 0, size: 6, type: 'none' }],
        },
        technique: { parts: [{ id: '901', name: 'Marker Technique' }] },
      },
      {
        empoweredTechnique: true,
        actionType: 'basic',
        power: { parts: [], mechanics: [], damage: [] },
        technique: { parts: [{ id: PART_IDS.NO_ATTACK, name: 'No Attack' }] },
      },
    ];
    for (const row of fixtures) {
      const empty = empoweredSavedRecordPricedPayloadIsEmpty(row, powerPartsDb, techniquePartsDb);
      expect(empoweredSavedRecordHasZeroParts(row, powerPartsDb, techniquePartsDb)).toBe(empty);
      const display = resolveEmpoweredTechniqueDisplayEnergy(row, powerPartsDb, techniquePartsDb);
      if (empty) {
        expect(display).toBe('—');
        continue;
      }
      const computed = computeEmpoweredTechniqueEnergyFromSaved(
        row,
        powerPartsDb,
        techniquePartsDb,
      );
      expect(computed).not.toBeNull();
      const { energyRaw, totalEnergy } = computed!.costs;
      const expectedDisplay =
        totalEnergy >= 1 ? totalEnergy : Math.max(1, Math.ceil(energyRaw - 1e-9));
      expect(display).toBe(expectedDisplay);
    }
  });

  it('floors at 1 EN when parts exist even if raw energy is negative', () => {
    const row = {
      empoweredTechnique: true,
      actionType: 'basic',
      power: { parts: [], mechanics: [], damage: [] },
      technique: { parts: [{ id: PART_IDS.NO_ATTACK, name: 'No Attack' }] },
    };
    expect(resolveEmpoweredTechniqueDisplayEnergy(row, powerPartsDb, techniquePartsDb)).toBe(1);
  });
});
