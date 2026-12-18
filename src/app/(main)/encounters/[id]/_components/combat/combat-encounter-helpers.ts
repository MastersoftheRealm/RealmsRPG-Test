/**
 * Combat encounter helpers (TASK-608 / TASK-666a)
 * ===============================================
 * Pure turn-order / initiative / roster builders for the combat encounter facade.
 */

import type { Combatant, CombatantType, Encounter, TrackedCombatant } from '@/types/encounter';
import type { CampaignCharacter, CampaignCharacterEncounterData } from '@/types/campaign';
import { generateId, rollInitiative } from '../encounter-view-helpers';
import { calculateEvasion } from '@/rules/calculations';
import { ENCOUNTER_DEFAULTS } from '@/rules/encounter-defaults';
import { ACTION_POINT_DEFAULTS } from '@/rules/constants';

/** Initiative order used for turn tracking and drag-reorder remapping. */
export function sortCombatantsForTurnOrder<T extends Combatant>(
  combatants: readonly T[],
  round: number,
): T[] {
  const companions = combatants.filter((c) => c.combatantType === 'companion');
  const nonCompanions = combatants.filter((c) => c.combatantType !== 'companion');
  if (round === 1) {
    const notSurprised = nonCompanions.filter((c) => !c.isSurprised);
    const surprised = nonCompanions.filter((c) => c.isSurprised);
    return [...notSurprised, ...surprised, ...companions];
  }
  return [...nonCompanions, ...companions];
}

/** Same groups the turn-order sort enforces. A move that crosses groups would snap back. */
function turnOrderGroup(combatant: Combatant, round: number): 'companion' | 'surprised' | 'open' {
  if (combatant.combatantType === 'companion') return 'companion';
  if (round === 1 && combatant.isSurprised) return 'surprised';
  return 'open';
}

/**
 * Move one step in the displayed turn order.
 * Returns null when the combatant is already at the edge of its group.
 */
export function moveCombatantInTurnOrder<T extends Combatant>(
  combatants: readonly T[],
  round: number,
  id: string,
  direction: -1 | 1,
): T[] | null {
  const sorted = sortCombatantsForTurnOrder(combatants, round);
  const index = sorted.findIndex((c) => c.id === id);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= sorted.length) return null;
  const current = sorted[index];
  const neighbor = sorted[nextIndex];
  if (!current || !neighbor) return null;
  if (turnOrderGroup(current, round) !== turnOrderGroup(neighbor, round)) return null;
  const next = [...sorted];
  next[index] = neighbor;
  next[nextIndex] = current;
  return next;
}

/** Apply a keyboard move and keep the current turn on the same combatant. */
export function applyCombatantTurnOrderMove(
  encounter: Encounter,
  id: string,
  direction: -1 | 1,
): Encounter {
  const oldSorted = sortCombatantsForTurnOrder(encounter.combatants, encounter.round);
  const combatants = moveCombatantInTurnOrder(encounter.combatants, encounter.round, id, direction);
  if (!combatants) return encounter;
  return {
    ...encounter,
    combatants,
    currentTurnIndex: remapTurnIndexAfterReorder(encounter.currentTurnIndex, oldSorted, combatants),
  };
}

export function remapTurnIndexAfterReorder(
  prevIndex: number,
  oldSorted: Combatant[],
  newSorted: Combatant[],
): number {
  if (prevIndex < 0) return prevIndex;
  const currentId = oldSorted[prevIndex]?.id;
  if (!currentId) return Math.min(prevIndex, Math.max(0, newSorted.length - 1));
  const nextIndex = newSorted.findIndex((c) => c.id === currentId);
  return nextIndex >= 0 ? nextIndex : Math.min(prevIndex, Math.max(0, newSorted.length - 1));
}

function sortByRollAndAcuity(a: Combatant, b: Combatant): number {
  if (b.initiative !== a.initiative) return b.initiative - a.initiative;
  return b.acuity - a.acuity;
}

/** Ally/enemy alternate order with companions last (Sort Initiative / auto-sort). */
export function orderCombatantsByInitiative<T extends Combatant>(combatants: readonly T[]): T[] {
  const companions = combatants
    .filter((c) => c.combatantType === 'companion')
    .sort(sortByRollAndAcuity);
  const allies = combatants.filter((c) => c.combatantType === 'ally').sort(sortByRollAndAcuity);
  const enemies = combatants.filter((c) => c.combatantType === 'enemy').sort(sortByRollAndAcuity);
  let startWithAlly = true;
  if (allies[0] && enemies[0]) {
    startWithAlly = sortByRollAndAcuity(allies[0], enemies[0]) <= 0;
  } else if (!allies[0]) {
    startWithAlly = false;
  }
  const sorted: T[] = [];
  const alliesCopy = [...allies];
  const enemiesCopy = [...enemies];
  let useAlly = startWithAlly;
  while (alliesCopy.length > 0 || enemiesCopy.length > 0) {
    if (useAlly && alliesCopy.length > 0) sorted.push(alliesCopy.shift()!);
    else if (!useAlly && enemiesCopy.length > 0) sorted.push(enemiesCopy.shift()!);
    else if (alliesCopy.length > 0) sorted.push(alliesCopy.shift()!);
    else if (enemiesCopy.length > 0) sorted.push(enemiesCopy.shift()!);
    useAlly = !useAlly;
  }
  return [...sorted, ...companions];
}

/** Omitted `autoSortInitiative` means on, matching the checkbox. */
export function autoSortInitiativeEnabled(
  encounter: Pick<Encounter, 'autoSortInitiative'>,
): boolean {
  return encounter.autoSortInitiative !== false;
}

/**
 * Replace the roster. When `sortByInitiative` is set, store initiative order and
 * keep the current turn on the same combatant.
 */
export function encounterWithCombatantRoster(
  encounter: Encounter,
  combatants: TrackedCombatant[],
  sortByInitiative: boolean,
): Encounter {
  if (!sortByInitiative) return { ...encounter, combatants };
  const oldSorted = sortCombatantsForTurnOrder(encounter.combatants, encounter.round);
  const ordered = orderCombatantsByInitiative(combatants);
  const newSorted = sortCombatantsForTurnOrder(ordered, encounter.round);
  return {
    ...encounter,
    combatants: ordered,
    currentTurnIndex: remapTurnIndexAfterReorder(encounter.currentTurnIndex, oldSorted, newSorted),
  };
}

/** Append combatants, sorting when Auto Sort Initiative is on. */
export function encounterAfterAddingCombatants(
  encounter: Encounter,
  added: readonly TrackedCombatant[],
): Encounter {
  if (added.length === 0) return encounter;
  return encounterWithCombatantRoster(
    encounter,
    [...encounter.combatants, ...added],
    autoSortInitiativeEnabled(encounter),
  );
}

/** Apply an edited roster. Re-sort only when an initiative value actually changed. */
export function encounterAfterInitiativeEdit(
  encounter: Encounter,
  combatants: TrackedCombatant[],
  initiativeChanged: boolean,
): Encounter {
  return encounterWithCombatantRoster(
    encounter,
    combatants,
    initiativeChanged && autoSortInitiativeEnabled(encounter),
  );
}

/** Turning Auto Sort Initiative on orders the current roster. Turning it off leaves order as-is. */
export function encounterAfterAutoSortToggle(encounter: Encounter, enabled: boolean): Encounter {
  const next = { ...encounter, autoSortInitiative: enabled };
  if (!enabled) return next;
  return encounterWithCombatantRoster(next, next.combatants, true);
}

export type NewCombatantForm = {
  name: string;
  initiative: number;
  acuity: number;
  maxHealth: number;
  maxEnergy: number;
  armor: number;
  evasion: number;
  combatantType: import('@/types/encounter').CombatantType;
  isAlly: boolean;
  isSurprised: boolean;
  quantity: number;
};

export function createEmptyNewCombatantForm(): NewCombatantForm {
  return {
    name: '',
    initiative: rollInitiative(0),
    acuity: 0,
    maxHealth: ENCOUNTER_DEFAULTS.MAX_HEALTH,
    maxEnergy: ENCOUNTER_DEFAULTS.MAX_ENERGY,
    armor: 0,
    evasion: ENCOUNTER_DEFAULTS.EVASION,
    combatantType: 'ally',
    isAlly: true,
    isSurprised: false,
    quantity: 1,
  };
}

/** Build 1–26 manual combatants from the add-sidebar form (A/B suffixes when qty > 1). */
export function buildManualCombatantsFromForm(form: NewCombatantForm): TrackedCombatant[] {
  const quantity = Math.max(1, Math.min(26, form.quantity || 1));
  const combatants: TrackedCombatant[] = [];
  for (let i = 0; i < quantity; i++) {
    const suffix = quantity > 1 ? ` ${String.fromCharCode(65 + i)}` : '';
    combatants.push({
      id: generateId(),
      name: form.name + suffix,
      initiative: form.initiative,
      acuity: form.acuity,
      maxHealth: form.maxHealth,
      maxEnergy: form.maxEnergy,
      armor: form.armor,
      evasion: form.evasion,
      currentHealth: form.maxHealth,
      currentEnergy: form.maxEnergy,
      ap: ACTION_POINT_DEFAULTS.PER_ROUND,
      conditions: [],
      notes: '',
      combatantType: form.combatantType,
      isAlly: form.combatantType === 'ally' || form.combatantType === 'companion',
      isSurprised: form.isSurprised,
      sourceType: 'manual',
    });
  }
  return combatants;
}

/** Next unused A–Z suffix for a duplicated combatant base name. */
function nextDuplicateCombatantName(combatantName: string, existingNames: string[]): string {
  const baseNameMatch = combatantName.match(/^(.+?)\s*[A-Z]?$/);
  const capturedBase = baseNameMatch?.[1];
  const baseName = capturedBase !== undefined ? capturedBase.trim() : combatantName;
  const escaped = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const usedSuffixes = existingNames
    .filter((n) => n.startsWith(baseName))
    .map((n) => {
      const m = n.match(new RegExp(`^${escaped}\\s*([A-Z])?$`));
      return m ? m[1] || '' : '';
    })
    .filter(Boolean);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let suffix = '';
  for (const letter of alphabet) {
    if (!usedSuffixes.includes(letter)) {
      suffix = ` ${letter}`;
      break;
    }
  }
  return baseName + suffix;
}

export function buildDuplicateCombatant(
  combatant: Combatant,
  existingNames: string[],
): TrackedCombatant {
  return {
    ...combatant,
    id: generateId(),
    name: nextDuplicateCombatantName(combatant.name, existingNames),
    currentHealth: combatant.maxHealth,
    currentEnergy: combatant.maxEnergy,
    conditions: [],
  };
}

/** Map campaign-character encounter payload → tracked combatant. */
export function buildCampaignCharacterCombatant(
  charMeta: CampaignCharacter,
  data: CampaignCharacterEncounterData,
): TrackedCombatant {
  const abilities = data.abilities || {};
  const acuity = abilities.acuity ?? 0;
  const d = data as Record<string, unknown>;
  return {
    id: generateId(),
    name: charMeta.characterName,
    initiative: rollInitiative(acuity),
    acuity,
    maxHealth: data.health?.max ?? ENCOUNTER_DEFAULTS.MAX_HEALTH,
    currentHealth:
      (d.currentHealth as number | undefined) ??
      data.health?.current ??
      data.health?.max ??
      ENCOUNTER_DEFAULTS.CURRENT_HEALTH,
    maxEnergy: data.energy?.max ?? ENCOUNTER_DEFAULTS.MAX_ENERGY,
    currentEnergy:
      (d.currentEnergy as number | undefined) ??
      data.energy?.current ??
      data.energy?.max ??
      ENCOUNTER_DEFAULTS.CURRENT_ENERGY,
    armor: 0,
    evasion: data.evasion ?? calculateEvasion(abilities.agility ?? 0),
    ap: (d.actionPoints as number | undefined) ?? ACTION_POINT_DEFAULTS.PER_ROUND,
    conditions: [],
    notes: '',
    combatantType: 'ally' as CombatantType,
    isAlly: true,
    isSurprised: false,
    sourceType: 'campaign-character' as const,
    sourceId: charMeta.characterId,
    sourceUserId: charMeta.userId,
  };
}
