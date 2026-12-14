import type { SelectableItem } from '@/components/patterns/select/unified-selection-modal';
import type { UserPower, UserTechnique } from '@/hooks/use-user-library';
import type {
  AddLibraryItemType,
  CodexDbRefs,
  EqItem,
  PowerSelectionMode,
} from '@/hooks/add-library-item/types';
import type { CodexPowerPart } from '@/types/codex';
import type { PowerPart } from '@/hooks/codex-types';
import type { CharacterPower, CharacterTechnique, Item } from '@/types';
import {
  composedPowerProficiencyParts,
  plainPowerProficiencyParts,
  resolvePowerComposition,
} from '@/lib/calculators';
import { persistEquipmentCost } from '@/lib/codex/equipment-list';
import { libraryItemToPowerDocument } from '@/lib/library-selectable-builders';

/** Shown with the existing add-to-character toast. Do not put a new sentence here. */
export class LibraryArmamentCostMissingError extends Error {
  constructor() {
    super('Failed to add to character');
    this.name = 'LibraryArmamentCostMissingError';
  }
}

function persistedLibraryRowCost(itemType: AddLibraryItemType, item: EqItem): number {
  if (itemType === 'equipment') return persistEquipmentCost(item);
  if (itemType !== 'weapon' && itemType !== 'armor' && itemType !== 'shield') return 0;
  const total = item.costs?.totalCurrency;
  if (typeof total !== 'number' || !Number.isFinite(total)) {
    throw new LibraryArmamentCostMissingError();
  }
  return total;
}

interface SavedPartLike {
  id?: string | number | undefined;
  name?: string | undefined;
  op_1_lvl?: number | undefined;
  op_2_lvl?: number | undefined;
  op_3_lvl?: number | undefined;
  applyDuration?: boolean | undefined;
  damageType?: string | null | undefined;
}

function findCodexPart(
  codexList: ReadonlyArray<
    Pick<CodexPowerPart, 'id' | 'name' | 'base_tp' | 'op_1_tp' | 'op_2_tp' | 'op_3_tp'>
  >,
  part: SavedPartLike,
): Pick<CodexPowerPart, 'id' | 'name' | 'base_tp' | 'op_1_tp' | 'op_2_tp' | 'op_3_tp'> | undefined {
  const id = part.id != null ? String(part.id).trim().toLowerCase() : '';
  const name = String(part.name ?? '')
    .trim()
    .toLowerCase();
  return codexList.find((c) => {
    const cId = c.id != null ? String(c.id).trim().toLowerCase() : '';
    const cName = String(c.name ?? '')
      .trim()
      .toLowerCase();
    return (id && cId === id) || (name && cName === name);
  });
}

/** Enrich saved part levels with codex TP so proficiency auto-add works reliably. */
function enrichSavedPart(
  part: SavedPartLike,
  codexList: ReadonlyArray<
    Pick<CodexPowerPart, 'id' | 'name' | 'base_tp' | 'op_1_tp' | 'op_2_tp' | 'op_3_tp'>
  >,
) {
  const codex = findCodexPart(codexList, part);
  return {
    id:
      part.id !== undefined && part.id !== ''
        ? String(part.id)
        : codex?.id != null
          ? String(codex.id)
          : undefined,
    name: part.name || codex?.name || '',
    base_tp: codex?.base_tp ?? 0,
    op_1_lvl: part.op_1_lvl ?? 0,
    op_1_tp: codex?.op_1_tp ?? 0,
    op_2_lvl: part.op_2_lvl ?? 0,
    op_2_tp: codex?.op_2_tp ?? 0,
    op_3_lvl: part.op_3_lvl ?? 0,
    op_3_tp: codex?.op_3_tp ?? 0,
    ...(part.applyDuration ? { applyDuration: true } : {}),
    ...(part.damageType !== undefined ? { damageType: part.damageType } : {}),
  };
}

export function mapSelectedToCharacterItems(
  itemType: AddLibraryItemType,
  selected: SelectableItem[],
  powerSelectionMode: PowerSelectionMode,
  dbs?: CodexDbRefs,
): CharacterPower[] | CharacterTechnique[] | Item[] {
  const selectedRaw = selected.map((s) => s.data as UserPower | UserTechnique | EqItem);
  const powerPartsDb = dbs?.powerPartsDb ?? [];
  const techniquePartsDb = dbs?.techniquePartsDb ?? [];
  const quantities = selected.reduce(
    (acc, s) => {
      const q = (s as SelectableItem & { quantity?: number | undefined }).quantity;
      if (q != null) acc[String(s.id)] = q;
      return acc;
    },
    {} as Record<string, number>,
  );

  if (itemType === 'power') {
    return (selectedRaw as Array<UserPower | UserTechnique>).map((entry) => {
      if (powerSelectionMode === 'empowered') {
        const raw = entry as unknown as Record<string, unknown>;
        const powerData = (raw.power as Record<string, unknown> | undefined) ?? {};
        const savedParts = (
          Array.isArray(powerData.parts) ? powerData.parts : []
        ) as SavedPartLike[];
        return {
          id: entry.id,
          name: entry.name,
          description: entry.description || '',
          parts: savedParts.map((p) => enrichSavedPart(p, powerPartsDb)),
          cost: 0,
          level: 1,
          damage: powerData.damage as CharacterPower['damage'],
          targetedDefenses:
            (powerData.targetedDefenses as string[] | undefined) ??
            (entry as { targetedDefenses?: string[] }).targetedDefenses,
          image_id: (entry as UserTechnique).image_id ?? null,
          image_url: (entry as UserTechnique).image_url ?? null,
        };
      }
      const power = entry as UserPower;
      const doc = libraryItemToPowerDocument(power);
      const partsDb = (dbs?.powerPartsDb ?? []) as PowerPart[];
      const composition = power.composition ? resolvePowerComposition(doc, partsDb) : null;
      const savedParts: SavedPartLike[] = composition
        ? composedPowerProficiencyParts(composition, partsDb)
        : plainPowerProficiencyParts(doc, partsDb);
      return {
        id: power.id,
        name: power.name,
        description: power.description || '',
        parts: savedParts.map((p) => enrichSavedPart(p, powerPartsDb)),
        cost: 0,
        level: 1,
        damage: power.damage as CharacterPower['damage'],
        targetedDefenses: (power as { targetedDefenses?: string[] }).targetedDefenses,
        image_id: power.image_id ?? null,
        image_url: power.image_url ?? null,
      };
    });
  }

  if (itemType === 'technique') {
    return (selectedRaw as UserTechnique[]).map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description || '',
      parts: (t.parts || []).map((p) => enrichSavedPart(p, techniquePartsDb)),
      cost: 0,
      actionType: t.actionType,
      isReaction: t.isReaction,
      damage: (t as { damage?: unknown | undefined }).damage as CharacterTechnique['damage'],
      targetedDefenses: (t as { targetedDefenses?: string[] }).targetedDefenses,
      image_id: t.image_id ?? null,
      image_url: t.image_url ?? null,
    }));
  }

  return (selectedRaw as EqItem[]).map((i) => {
    const props = (i.properties || []) as EqItem['properties'];
    const qty = itemType === 'equipment' ? (quantities[String(i.id)] ?? 1) : 1;
    return {
      id: i.id,
      name: String(i.name ?? ''),
      description: String(i.description ?? ''),
      type: itemType === 'equipment' ? 'equipment' : itemType,
      properties: props as unknown as Item['properties'],
      damage: i.damage as Item['damage'],
      armor: i.armorValue ?? 0,
      equipped: false,
      quantity: Math.max(1, Math.floor(Number(qty)) || 1),
      cost: persistedLibraryRowCost(itemType, i),
      category: itemType === 'equipment' ? i.category : undefined,
      rarity: itemType === 'equipment' ? (i.rarity as Item['rarity']) : undefined,
      image_id: i.image_id ?? null,
      image_url: i.image_url ?? null,
    };
  });
}
