import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { formatEnergyStat } from './power-calc';
import { computeEmpoweredTechniqueEnergyFromSaved } from './empowered-technique-payload';
import { empoweredSavedRecordHasZeroParts } from './empowered-saved-record';

/** Published list energy: dash only for zero cost input or unloaded codex; else min-1 floor on raw. */
export function resolveEmpoweredTechniqueDisplayEnergy(
  item: unknown,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
): string | number {
  if (!powerPartsDb.length || !techniquePartsDb.length) {
    return formatEnergyStat(0);
  }
  if (empoweredSavedRecordHasZeroParts(item, powerPartsDb, techniquePartsDb)) {
    return formatEnergyStat(0);
  }
  const computed = computeEmpoweredTechniqueEnergyFromSaved(item, powerPartsDb, techniquePartsDb);
  if (!computed) {
    return formatEnergyStat(0);
  }
  const { energyRaw, totalEnergy } = computed.costs;
  if (totalEnergy >= 1) {
    return totalEnergy;
  }
  return Math.max(1, Math.ceil(energyRaw - 1e-9));
}

/** Training points from the shared saved cost path; undefined when codex is unloaded. */
export function resolveEmpoweredTechniqueDisplayTrainingPoints(
  item: unknown,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
): number | undefined {
  if (!powerPartsDb.length || !techniquePartsDb.length) {
    return undefined;
  }
  if (empoweredSavedRecordHasZeroParts(item, powerPartsDb, techniquePartsDb)) {
    return undefined;
  }
  return computeEmpoweredTechniqueEnergyFromSaved(item, powerPartsDb, techniquePartsDb)
    ?.trainingPoints;
}