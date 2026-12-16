import type { Character } from '@/types';
import { leanInventoryRowForCharacterSave } from '@/lib/character/inventory-row-clean';

/** Matches `assert_character_document_mapped` array entry allow-lists in Collin's SQL (read-only). */
export const RELATIONAL_SAVE_ENTRY_ALLOWLIST = {
  powers: ['id', 'name', 'innate', 'selectedVariantId'],
  techniques: ['id', 'name'],
  traits: ['id', 'name'],
  feats: ['id', 'name', 'description', 'currentUses', 'customName', 'note'],
  archetypeFeats: ['id', 'name', 'description', 'currentUses', 'customName', 'note'],
  proficiencies: [
    'kind',
    'id',
    'refId',
    'name',
    'damageType',
    'op1Level',
    'op2Level',
    'op3Level',
    'baseTP',
    'op1TP',
    'op2TP',
    'op3TP',
    'custom',
  ],
} as const;

const POWER_KEYS = new Set<string>(RELATIONAL_SAVE_ENTRY_ALLOWLIST.powers);
const TECHNIQUE_KEYS = new Set<string>(RELATIONAL_SAVE_ENTRY_ALLOWLIST.techniques);
const TRAIT_KEYS = new Set<string>(RELATIONAL_SAVE_ENTRY_ALLOWLIST.traits);
const PROFICIENCY_KEYS = new Set<string>(RELATIONAL_SAVE_ENTRY_ALLOWLIST.proficiencies);

const EQUIPMENT_LIST_KEYS = ['weapons', 'shields', 'items', 'accessories'] as const;

function pickAllowlisted(
  entry: Record<string, unknown>,
  allowed: Set<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (entry[key] !== undefined) out[key] = entry[key];
  }
  return out;
}

function leanPowerEntryForRelationalSave(entry: unknown): Record<string, unknown> | null {
  if (typeof entry === 'string') return pickAllowlisted({ name: entry }, POWER_KEYS);
  if (!entry || typeof entry !== 'object') return null;
  const power = entry as Record<string, unknown>;
  const clean = pickAllowlisted(power, POWER_KEYS);
  if (!clean.id && !clean.name) return null;
  clean.innate = !!power.innate;
  return clean;
}

function leanTechniqueEntryForRelationalSave(entry: unknown): Record<string, unknown> | null {
  if (typeof entry === 'string') return pickAllowlisted({ name: entry }, TECHNIQUE_KEYS);
  if (!entry || typeof entry !== 'object') return null;
  const tech = entry as Record<string, unknown>;
  const clean = pickAllowlisted(tech, TECHNIQUE_KEYS);
  return Object.keys(clean).length > 0 ? clean : null;
}

function leanTraitEntryForRelationalSave(entry: unknown): string | Record<string, unknown> | null {
  if (typeof entry === 'string') return entry;
  if (!entry || typeof entry !== 'object') return null;
  const clean = pickAllowlisted(entry as Record<string, unknown>, TRAIT_KEYS);
  if (clean.name || clean.id) return clean;
  return null;
}

function leanProficiencyEntryForRelationalSave(entry: unknown): Record<string, unknown> | null {
  if (!entry || typeof entry !== 'object') return null;
  const clean = pickAllowlisted(entry as Record<string, unknown>, PROFICIENCY_KEYS);
  return Object.keys(clean).length > 0 ? clean : null;
}

export function leanPowersForRelationalSave(
  powers: Character['powers'] | undefined,
): Character['powers'] | undefined {
  if (powers === undefined) return undefined;
  if (!Array.isArray(powers)) return powers;
  return powers
    .map(leanPowerEntryForRelationalSave)
    .filter((row): row is Record<string, unknown> => row !== null) as Character['powers'];
}

export function leanTechniquesForRelationalSave(
  techniques: Character['techniques'] | undefined,
): Character['techniques'] | undefined {
  if (techniques === undefined) return undefined;
  if (!Array.isArray(techniques)) return techniques;
  return techniques
    .map(leanTechniqueEntryForRelationalSave)
    .filter((row): row is Record<string, unknown> => row !== null) as Character['techniques'];
}

function leanTraitsForRelationalSave(traits: unknown): unknown {
  if (traits === undefined) return undefined;
  if (!Array.isArray(traits)) return traits;
  return traits
    .map(leanTraitEntryForRelationalSave)
    .filter((row): row is string | Record<string, unknown> => row !== null);
}

export function leanProficienciesForRelationalSave(
  proficiencies: Character['proficiencies'] | undefined,
): Character['proficiencies'] | undefined {
  if (proficiencies === undefined) return undefined;
  if (!Array.isArray(proficiencies)) return proficiencies;
  return proficiencies
    .map(leanProficiencyEntryForRelationalSave)
    .filter((row): row is Record<string, unknown> => row !== null) as Character['proficiencies'];
}

export function leanEquipmentForRelationalSave(
  equipment: Character['equipment'] | undefined,
): Character['equipment'] | undefined {
  if (equipment === undefined) return undefined;
  if (equipment === null || typeof equipment !== 'object') return equipment;
  const equip = equipment as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const key of EQUIPMENT_LIST_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(equip, key)) continue;
    const list = equip[key];
    if (Array.isArray(list)) {
      out[key] = list.map(leanInventoryRowForCharacterSave).filter(Boolean);
    }
  }
  if (Object.prototype.hasOwnProperty.call(equip, 'armor')) {
    const armor = equip.armor;
    if (Array.isArray(armor)) {
      out.armor = armor.map(leanInventoryRowForCharacterSave).filter(Boolean);
    } else if (armor && typeof armor === 'object') {
      const lean = leanInventoryRowForCharacterSave(armor);
      if (lean) out.armor = lean;
    }
  }
  for (const slot of ['mainHand', 'offHand'] as const) {
    if (equip[slot] !== undefined) {
      const lean = leanInventoryRowForCharacterSave(equip[slot]);
      if (lean) out[slot] = lean;
    }
  }

  return out as Character['equipment'];
}

function omitInventoryRowIdFromEquipmentEntry(entry: unknown): unknown {
  if (typeof entry === 'string') return entry;
  if (!entry || typeof entry !== 'object') return entry;
  const row = entry as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(row, 'inventoryRowId')) return entry;
  const rest = { ...row };
  delete rest.inventoryRowId;
  return rest;
}

/**
 * Duplicate create only: relational load includes source `inventoryRowId`s; inserts must let
 * the database mint new row ids (see `insert_character_inventory_item`).
 */
export function stripEquipmentInventoryRowIdsForDuplicate(
  equipment: Character['equipment'] | undefined,
): Character['equipment'] | undefined {
  if (equipment === undefined) return undefined;
  if (equipment === null || typeof equipment !== 'object') return equipment;
  const equip = equipment as Record<string, unknown>;

  for (const key of EQUIPMENT_LIST_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(equip, key)) continue;
    const list = equip[key];
    if (Array.isArray(list)) {
      equip[key] = list.map(omitInventoryRowIdFromEquipmentEntry);
    }
  }
  if (Object.prototype.hasOwnProperty.call(equip, 'armor')) {
    const armor = equip.armor;
    if (Array.isArray(armor)) {
      equip.armor = armor.map(omitInventoryRowIdFromEquipmentEntry);
    } else if (armor && typeof armor === 'object') {
      equip.armor = omitInventoryRowIdFromEquipmentEntry(armor);
    }
  }
  for (const slot of ['mainHand', 'offHand'] as const) {
    if (equip[slot] !== undefined) {
      equip[slot] = omitInventoryRowIdFromEquipmentEntry(equip[slot]);
    }
  }

  return equipment;
}

/** Trim array fields on a save patch/document before relational RPCs. */
export function leanCharacterArrayFieldsForRelationalSave(cleaned: Record<string, unknown>): void {
  if (cleaned.powers !== undefined) {
    cleaned.powers = leanPowersForRelationalSave(cleaned.powers as Character['powers']) ?? [];
  }
  if (cleaned.techniques !== undefined) {
    cleaned.techniques =
      leanTechniquesForRelationalSave(cleaned.techniques as Character['techniques']) ?? [];
  }
  if (cleaned.traits !== undefined) {
    cleaned.traits = leanTraitsForRelationalSave(cleaned.traits) ?? [];
  }
  if (cleaned.proficiencies !== undefined) {
    cleaned.proficiencies =
      leanProficienciesForRelationalSave(cleaned.proficiencies as Character['proficiencies']) ?? [];
  }
  if (cleaned.equipment !== undefined) {
    cleaned.equipment =
      leanEquipmentForRelationalSave(cleaned.equipment as Character['equipment']) ?? {};
  }
}
