/**
 * Creature Creator - Display Item Transformers
 * =============================================
 * Transform user library data into DisplayItem format for use with
 * selection modals and GridListRow list sections.
 */

import type { Item } from '@/types';
import type { DisplayItem, ItemStat } from '@/types/items';
import type { UserPower, UserTechnique, UserItem } from '@/hooks/use-user-library';
import type { PowerComposition } from '@/lib/calculators/power-composition';
import type { CreatureFeat as CodexCreatureFeat, ItemProperty } from '@/hooks/codex-types';
import type { PowerPart, TechniquePart } from '@/hooks';
import {
  derivePowerDisplay,
  finalizePowerEnergy,
  formatPowerDamage,
} from '@/lib/calculators/power-calc';
import { libraryItemToPowerDocument } from '@/lib/library-selectable-builders';
import { composedPowerDamage } from '@/lib/calculators/power-composition';
import { powerVariantsDetailSection, withPowerReverseNote } from '@/lib/power-variant-chips';
import { deriveTechniqueDisplay } from '@/lib/calculators/technique-calc';
import {
  deriveItemDisplay,
  deriveShieldDamageFromProperties,
  type ItemDamage,
  type ItemPropertyPayload,
} from '@/lib/calculators/item-calc';
import { assignCreaturePowerInstance } from '@/lib/game/creature-power-instances';

// =============================================================================
// Creature Types (for conversion back from DisplayItem)
// =============================================================================

export interface CreaturePower {
  id: string;
  /** Library document id when `id` is a per-row instance id (86e3jx636). */
  sourceId?: string | undefined;
  /** Unique per row in the creature loadout; used for remove/toggle when duplicates exist. */
  instanceId?: string | undefined;
  name: string;
  energy: number;
  tp?: number | undefined;
  action: string;
  duration: string;
  range: string;
  area: string;
  damage: string;
  innate?: boolean | undefined;
  image_id?: string | null | undefined;
  image_url?: string | null | undefined;
  description?: string | undefined;
  variantLabel?: string | undefined;
  variantHelp?: string | undefined;
  variantChips?: { name: string; description?: string | undefined }[] | undefined;
  /** Library parts and composition, so an unmatched row can recompute from live Codex. */
  parts?: UserPower['parts'] | undefined;
  composition?: PowerComposition | undefined;
  actionType?: string | undefined;
  isReaction?: boolean | undefined;
  rangeValue?: UserPower['range'] | undefined;
  areaValue?: UserPower['area'] | undefined;
  durationValue?: UserPower['duration'] | undefined;
  damageValue?: UserPower['damage'] | undefined;
}

export interface CreatureTechnique {
  id: string;
  name: string;
  energy: number;
  tp: number;
  action: string;
  weapon: string;
  damage: string;
  image_id?: string | null | undefined;
  image_url?: string | null | undefined;
  /** Library parts, so repeated technique parts can be priced from live Codex. */
  parts?: UserTechnique['parts'] | undefined;
}

/** Where a creature builder feat was chosen from (shown in feat list and persisted on save). */
export type CreatureFeatSourceType =
  | 'creature'
  | 'character'
  | 'archetype'
  | 'trait'
  | 'flaw'
  | 'characteristic';

const CREATURE_FEAT_SOURCE_LABELS: Record<CreatureFeatSourceType, string> = {
  creature: 'Creature',
  character: 'Character',
  archetype: 'Archetype',
  trait: 'Trait',
  flaw: 'Flaw',
  characteristic: 'Characteristic',
};

export function labelCreatureFeatSource(source: CreatureFeatSourceType | undefined): string {
  if (!source) return '-';
  return CREATURE_FEAT_SOURCE_LABELS[source];
}

export type FeatCatalogKind = 'creature' | 'player' | 'trait';

/** Codex tables use separate id sequences. The same number can exist in more than one. */
export type FeatSourceLookup = {
  creatureFeatIds: Set<string>;
  creatureFeatNames?: Map<string, string> | undefined;
  codexFeatById: Map<string, { char_feat?: boolean | undefined; name?: string | undefined }>;
  traitById: Map<
    string,
    {
      flaw?: boolean | undefined;
      characteristic?: boolean | undefined;
      name?: string | undefined;
    }
  >;
};

function catalogName(name: string | null | undefined): string {
  return name?.trim().toLowerCase() ?? '';
}

/**
 * Which catalog a stored creature-builder feat belongs to.
 * A saved source wins. Without one, an id that exists in a single catalog uses that catalog.
 * An id in more than one catalog matches the saved name, or stays unset.
 */
export function classifyStoredFeatCatalog(
  feat: Pick<CreatureFeat, 'id' | 'name' | 'featSourceType'>,
  lookup: FeatSourceLookup,
): FeatCatalogKind | undefined {
  const source = feat.featSourceType;
  if (source === 'creature') return 'creature';
  if (source === 'character' || source === 'archetype') return 'player';
  if (source === 'trait' || source === 'flaw' || source === 'characteristic') return 'trait';
  if (source) return undefined;

  const id = String(feat.id);
  const hits: FeatCatalogKind[] = [];
  if (lookup.creatureFeatIds.has(id)) hits.push('creature');
  if (lookup.codexFeatById.has(id)) hits.push('player');
  if (lookup.traitById.has(id)) hits.push('trait');
  if (hits.length === 1) return hits[0];
  if (hits.length === 0) return undefined;

  const stored = catalogName(feat.name);
  const named = hits.filter((hit) => {
    if (!stored) return false;
    if (hit === 'creature') return catalogName(lookup.creatureFeatNames?.get(id)) === stored;
    if (hit === 'player') return catalogName(lookup.codexFeatById.get(id)?.name) === stored;
    return catalogName(lookup.traitById.get(id)?.name) === stored;
  });
  return named.length === 1 ? named[0] : undefined;
}

export function buildFeatSourceLookup(
  creatureFeats: readonly { id: string | number; name?: string | null | undefined }[],
  codexFeats: readonly {
    id: string | number;
    name?: string | null | undefined;
    char_feat?: boolean | null | undefined;
  }[],
  traits: readonly {
    id: string | number;
    name?: string | null | undefined;
    flaw?: boolean | null | undefined;
    characteristic?: boolean | null | undefined;
  }[],
): FeatSourceLookup {
  return {
    creatureFeatIds: new Set(creatureFeats.map((feat) => String(feat.id))),
    creatureFeatNames: new Map(creatureFeats.map((feat) => [String(feat.id), feat.name ?? ''])),
    codexFeatById: new Map(
      codexFeats.map((feat) => [
        String(feat.id),
        {
          ...(feat.char_feat != null ? { char_feat: feat.char_feat } : {}),
          ...(feat.name != null ? { name: feat.name } : {}),
        },
      ]),
    ),
    traitById: new Map(
      traits.map((trait) => [
        String(trait.id),
        {
          ...(trait.flaw != null ? { flaw: trait.flaw } : {}),
          ...(trait.characteristic != null ? { characteristic: trait.characteristic } : {}),
          ...(trait.name != null ? { name: trait.name } : {}),
        },
      ]),
    ),
  };
}

/** Resolve source when older saves omit `featSourceType`. */
export function inferCreatureFeatSource(
  feat: Pick<CreatureFeat, 'id' | 'name' | 'featSourceType'>,
  lookup: FeatSourceLookup,
): CreatureFeatSourceType | undefined {
  if (feat.featSourceType) return feat.featSourceType;
  const catalog = classifyStoredFeatCatalog(feat, lookup);
  if (catalog === 'creature') return 'creature';
  if (catalog === 'player') {
    const row = lookup.codexFeatById.get(String(feat.id));
    return row?.char_feat ? 'character' : 'archetype';
  }
  if (catalog === 'trait') {
    const trait = lookup.traitById.get(String(feat.id));
    if (trait?.flaw) return 'flaw';
    if (trait?.characteristic) return 'characteristic';
    return 'trait';
  }
  return undefined;
}

export interface CreatureFeat {
  id: string;
  name: string;
  description?: string | undefined;
  points?: number | undefined;
  featSourceType?: CreatureFeatSourceType | undefined;
  /** Set when a Movement or Senses card owns this row, so it is not also listed as a feat. */
  boundControl?: boolean | undefined;
}

export interface CreatureArmament {
  id: string;
  name: string;
  type: string;
  tp: number;
  currency: number;
  rarity: string;
  /** Equipment stack size when stored; omit when unknown (do not fake 1). */
  quantity?: number | undefined;
  damage?: string | undefined;
  range?: string | undefined;
  description?: string | undefined;
  properties?: Array<{
    id?: number | undefined;
    name?: string | undefined;
    op_1_lvl?: number | undefined;
  }>;
  damageReduction?: number | undefined;
  armorValue?: number | undefined;
  shieldDamage?: { amount: number; size: number } | null | undefined;
  shieldDR?: { amount: number; size: number } | null | undefined;
  image_id?: string | null | undefined;
  image_url?: string | null | undefined;
}

// =============================================================================
// Power Transformer
// =============================================================================

export function transformUserPowerToDisplayItem(
  power: UserPower,
  partsDb: PowerPart[],
): DisplayItem {
  const display = derivePowerDisplay(libraryItemToPowerDocument(power), partsDb);
  const damageStr = formatPowerDamage(
    display.composition ? composedPowerDamage(display.composition) : power.damage,
  );
  const variantSection = display.composition
    ? powerVariantsDetailSection(display.composition)
    : undefined;
  const description = display.composition
    ? withPowerReverseNote(power.description, display.composition)
    : power.description;

  const stats: ItemStat[] = [
    { label: 'Energy', value: finalizePowerEnergy(display.energy ?? 0) },
    { label: 'Action', value: display.actionType },
    { label: 'Damage', value: damageStr || '-' },
    { label: 'Area', value: display.area && display.area !== '-' ? display.area : '-' },
  ];

  return {
    id: power.docId,
    name: power.name,
    description,
    category: 'power',
    stats,
    details: [
      { label: 'Duration', value: display.duration },
      ...(damageStr ? [{ label: 'Damage', value: damageStr }] : []),
    ],
    badges: [],
    sourceData: {
      id: power.docId,
      name: power.name,
      energy: display.energy,
      tp: display.tp,
      action: display.actionType,
      duration: display.duration,
      range: display.range,
      area: display.area,
      damage: damageStr,
      innate: false,
      image_id: power.image_id ?? null,
      image_url: power.image_url ?? null,
      description,
      parts: power.parts ?? [],
      ...(power.composition ? { composition: power.composition } : {}),
      ...(power.actionType ? { actionType: power.actionType } : {}),
      ...(power.isReaction ? { isReaction: true } : {}),
      ...(power.range ? { rangeValue: power.range } : {}),
      ...(power.area ? { areaValue: power.area } : {}),
      ...(power.duration ? { durationValue: power.duration } : {}),
      ...(power.damage ? { damageValue: power.damage } : {}),
      ...(variantSection
        ? {
            variantLabel: variantSection.label,
            ...(variantSection.labelHelp ? { variantHelp: variantSection.labelHelp } : {}),
            variantChips: variantSection.chips.map((chip) => ({
              name: chip.name,
              ...(chip.description ? { description: chip.description } : {}),
            })),
          }
        : {}),
    },
  };
}

export function displayItemToCreaturePower(item: DisplayItem): CreaturePower {
  return assignCreaturePowerInstance(item.sourceData as CreaturePower);
}

// =============================================================================
// Technique Transformer
// =============================================================================

export function transformUserTechniqueToDisplayItem(
  technique: UserTechnique,
  partsDb: TechniquePart[],
): DisplayItem {
  const display = deriveTechniqueDisplay(
    {
      name: technique.name,
      description: technique.description,
      parts: technique.parts || [],
      damage: technique.damage?.[0],
      weapon: technique.weapon,
    },
    partsDb,
  );

  const stats: ItemStat[] = [
    { label: 'Energy', value: finalizePowerEnergy(display.energy ?? 0) },
    { label: 'Action', value: display.actionType },
    { label: 'Attack', value: display.weaponName || '-' },
    { label: 'Training Pts', value: display.tp },
  ];

  return {
    id: technique.docId,
    name: technique.name,
    description: technique.description,
    category: 'technique',
    stats,
    details: [...(display.damageStr ? [{ label: 'Damage', value: display.damageStr }] : [])],
    badges: [],
    sourceData: {
      id: technique.docId,
      name: technique.name,
      energy: display.energy,
      tp: display.tp,
      action: display.actionType,
      weapon: display.weaponName,
      damage: display.damageStr,
      image_id: technique.image_id ?? null,
      image_url: technique.image_url ?? null,
      parts: technique.parts || [],
    },
  };
}

export function displayItemToCreatureTechnique(item: DisplayItem): CreatureTechnique {
  return item.sourceData as CreatureTechnique;
}

// =============================================================================
// Feat Transformer
// =============================================================================

export function transformCreatureFeatToDisplayItem(
  feat: CodexCreatureFeat,
  selectedIds: Set<string> = new Set(),
): DisplayItem | null {
  // Already on the creature, or the stored mechanic toggle marks it as not a picker row.
  if (selectedIds.has(feat.id)) return null;
  if (feat.mechanic === true) return null;

  const points = feat.points ?? 1;

  return {
    id: feat.id,
    name: feat.name,
    description: feat.description,
    category: 'feat',
    cost: points,
    costLabel: points === 1 ? 'pt' : 'pts',
    stats: [],
    details: [],
    badges: [],
    sourceData: {
      id: feat.id,
      name: feat.name,
      description: feat.description,
      points,
      featSourceType: 'creature' as const,
    },
  };
}

export function displayItemToCreatureFeat(item: DisplayItem): CreatureFeat {
  return item.sourceData as CreatureFeat;
}

// =============================================================================
// Armament (Item) Transformer
// =============================================================================

export function transformUserItemToDisplayItem(
  item: UserItem,
  propertiesDb: ItemProperty[],
): DisplayItem {
  // Convert item to expected format for deriveItemDisplay
  const typeMap: Record<string, 'Armor' | 'Weapon' | 'Shield' | 'Accessory'> = {
    weapon: 'Weapon',
    armor: 'Armor',
    shield: 'Shield',
    equipment: 'Accessory',
  };

  // Convert properties to ItemPropertyPayload format (preserve op_1_lvl for TP/range/cost)
  const propertyPayloads: ItemPropertyPayload[] = (item.properties || []).map((prop) => {
    if (typeof prop === 'string') {
      return { name: prop };
    }
    return {
      id: prop.id,
      name: prop.name || '',
      op_1_lvl: prop.op_1_lvl,
    };
  });

  const itemDoc = {
    name: item.name,
    description: item.description,
    armamentType: typeMap[item.type] || 'Weapon',
    properties: propertyPayloads,
    damage: item.damage as ItemDamage[] | undefined,
  };

  const display = deriveItemDisplay(itemDoc, propertiesDb);
  let damageStr = display.damage;
  if (!damageStr && item.type === 'shield') {
    const sd = deriveShieldDamageFromProperties(propertyPayloads);
    if (sd) damageStr = sd;
  }

  const stats: ItemStat[] = [
    { label: 'Type', value: item.type.charAt(0).toUpperCase() + item.type.slice(1) },
    { label: 'TP', value: display.totalTP || 0 },
    { label: 'Cost', value: `${display.currencyCost || 0}c` },
  ];

  return {
    id: item.docId,
    name: item.name,
    description: item.description,
    category: 'item',
    type: item.type,
    stats,
    details: [],
    badges: [{ label: display.rarity || 'Common', variant: 'default' }],
    sourceData: {
      id: item.docId,
      name: item.name,
      type: item.type || 'equipment',
      tp: display.totalTP || 0,
      currency: display.currencyCost || 0,
      rarity: display.rarity || 'Common',
      damage: damageStr || undefined,
      range: display.range || undefined,
      description: item.description,
      properties: (item.properties || []).map((prop) => ({
        id: typeof prop === 'string' ? undefined : prop.id,
        name: typeof prop === 'string' ? prop : prop.name,
        op_1_lvl: typeof prop === 'string' ? undefined : prop.op_1_lvl,
      })),
      damageReduction: item.damageReduction,
      armorValue: item.armorValue,
      shieldDamage: item.shieldDamage ?? null,
      shieldDR: item.shieldDR ?? null,
      image_id: item.image_id ?? null,
      image_url: item.image_url ?? null,
    },
  };
}

export function displayItemToCreatureArmament(item: DisplayItem): CreatureArmament {
  return item.sourceData as CreatureArmament;
}

/** One-off sheet custom equipment → creature inventory equipment bucket (TASK-816). */
export function customEquipmentItemToCreatureArmament(item: Item): CreatureArmament {
  return {
    id: String(item.id),
    name: item.name.trim(),
    type: 'equipment',
    tp: 0,
    currency: typeof item.cost === 'number' ? item.cost : 0,
    rarity: 'Common',
    quantity: item.quantity,
    description: item.description,
  };
}
