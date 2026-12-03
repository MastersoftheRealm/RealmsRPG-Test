import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { formatEnergyStat } from './power-calc';
import { computeEmpoweredTechniqueEnergyFromSaved } from './empowered-technique-payload';
import { empoweredSavedRecordHasZeroParts } from './empowered-saved-record';

/** Listed energy: dash when codex is unloaded or the row has zero parts; else computed min-1 floor. */
export function resolveEmpoweredTechniqueDisplayEnergy(
  item: unknown,
  powerPartsDb: PowerPart[],
  techniquePartsDb: TechniquePart[],
): string | number {
  if (!powerPartsDb.length || !techniquePartsDb.length) {
    return formatEnergyStat(0);
  }
  if (empoweredSavedRecordHasZeroParts(item)) {
    return formatEnergyStat(0);
  }
  const computed = computeEmpoweredTechniqueEnergyFromSaved(item, powerPartsDb, techniquePartsDb);
  if (!computed) {
    return formatEnergyStat(0);
  }
  if (computed.costs.energyRaw < 0) {
    return formatEnergyStat(0);
  }
  if (
    computed.totalEnergy === '—' ||
    (typeof computed.totalEnergy === 'number' && computed.totalEnergy < 1)
  ) {
    return 1;
  }
  return computed.totalEnergy;
}
