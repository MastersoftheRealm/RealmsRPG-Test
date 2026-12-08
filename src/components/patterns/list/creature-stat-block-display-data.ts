import { resolveListRowThumbnail } from '@/lib/list-row-image';
import type { EntityPowerRow, EntityTechniqueRow } from './entity-library-sections';
import {
  derivePowerDisplay,
  finalizePowerEnergy,
  formatPowerDamage,
} from '@/lib/calculators/power-calc';
import {
  composedPowerCategoryDamage,
  composedPowerSavedParts,
} from '@/lib/calculators/power-composition';
import { libraryItemToPowerDocument } from '@/lib/library-selectable-builders';
import { deriveTechniqueDisplay } from '@/lib/calculators/technique-calc';
import {
  composedPowerDamageLabel,
  powerVariantsDetailSection,
  withPowerReverseNote,
} from '@/lib/power-variant-chips';
import { codexSpecificBaseSkillId, isCodexSubSkill } from '@/lib/game/codex-base-skill';
import {
  calculateSkillBonusWithProficiency,
  calculateSubSkillBonusWithProficiency,
} from '@/lib/game/formulas';
import { glrSurfaceDetailSections, partsProficienciesSection } from '@/lib/chip/list-row-metadata';
import {
  derivePartCategories,
  formatPartCategoriesColumn,
  powerHasDamageCategory,
  withDamageCategory,
} from '@/lib/library/power-technique-categories';
import { ABILITY_ABBR } from '@/lib/game/constants';
import type { Abilities, AbilityName } from '@/types';
import type { LibraryPower, LibraryTechnique } from '@/types/library';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import type { CreatureData } from './creature-stat-block-types';
import {
  getAbilityValue,
  isListedSavedCreatureSkill,
  partsToChips,
} from './creature-stat-block-helpers';

type LibraryPowerLike = LibraryPower & { docId?: string | undefined };
type LibraryTechniqueLike = LibraryTechnique & { docId?: string | undefined };

type IndexedLibraryItem = {
  docId?: string | undefined;
  id?: string | number | null | undefined;
  name?: string | null | undefined;
};

/** User lists key by docId + id; official codex rows key by id only (master semantics). */
function buildLibraryItemIndexes<T extends IndexedLibraryItem>(
  items: readonly T[],
  source: 'user' | 'official',
): { byId: Map<string, T>; byName: Map<string, T> } {
  const byId = new Map<string, T>();
  const byName = new Map<string, T>();
  for (const item of items) {
    if (source === 'user') {
      if (item.docId) byId.set(String(item.docId), item);
      if (item.id) byId.set(String(item.id), item);
    } else {
      const id = item.id != null ? String(item.id) : '';
      if (id) byId.set(id, item);
    }
    if (item.name) byName.set(String(item.name).trim().toLowerCase(), item);
  }
  return { byId, byName };
}

function resolveLibraryItemMatch<T extends IndexedLibraryItem>(
  refId: string | number | undefined,
  refName: string | undefined,
  indexes: { byId: Map<string, T>; byName: Map<string, T> },
): T | undefined {
  const { byId, byName } = indexes;
  return (
    (refId ? byId.get(String(refId)) : undefined) ??
    (refName ? byName.get(String(refName).trim().toLowerCase()) : undefined)
  );
}

function creatureRowImageRecord(
  enriched:
    | { image_id?: string | null | undefined; image_url?: string | null | undefined }
    | null
    | undefined,
  ref: { image_id?: string | null | undefined; image_url?: string | null | undefined },
) {
  return {
    image_id: enriched?.image_id ?? ref.image_id,
    image_url: enriched?.image_url ?? ref.image_url,
  };
}

type SavedPartRef =
  | string
  | {
      id?: string | number | undefined;
      name?: string | undefined;
      op_1_lvl?: number | undefined;
      op_2_lvl?: number | undefined;
      op_3_lvl?: number | undefined;
      applyDuration?: boolean | undefined;
    };

function objectPartsOnly(
  parts: SavedPartRef[],
): NonNullable<import('@/lib/calculators/power-calc').PowerDocument['parts']> {
  return parts
    .filter((part): part is Exclude<SavedPartRef, string> => typeof part !== 'string')
    .map((part) => ({
      id: typeof part.id === 'number' ? part.id : undefined,
      name: part.name,
      op_1_lvl: part.op_1_lvl,
      op_2_lvl: part.op_2_lvl,
      op_3_lvl: part.op_3_lvl,
      ...(part.applyDuration ? { applyDuration: true } : {}),
    }));
}

function structuredMechanic<T>(value: string | T | undefined): T | undefined {
  if (value == null || typeof value === 'string') return undefined;
  return value;
}

type SkillDbEntry = {
  id?: string | number | undefined;
  name?: string | undefined;
  ability?: string | undefined;
  description?: string | undefined;
  base_skill_id?: string | number | null | undefined;
};

export function buildPowersForDisplay(
  creature: CreatureData,
  userPowers: LibraryPowerLike[],
  officialPowers: LibraryPower[],
  powerPartsDb: PowerPart[],
): EntityPowerRow[] {
  const refs = Array.isArray(creature.powers) ? creature.powers : [];
  if (refs.length === 0) return [];

  const userIndexes = buildLibraryItemIndexes<LibraryPowerLike>(userPowers, 'user');
  const officialIndexes = buildLibraryItemIndexes<LibraryPower>(officialPowers, 'official');

  return refs.map((ref, idx): EntityPowerRow => {
    const refId =
      (ref as { sourceId?: string | undefined; id?: string | undefined }).sourceId ??
      (ref as { id?: string | undefined }).id;
    const refName = ref.name;

    const userMatch = resolveLibraryItemMatch(refId, refName, userIndexes);
    const officialMatch = resolveLibraryItemMatch(refId, refName, officialIndexes);

    const enriched = userMatch
      ? {
          name: userMatch.name,
          description: userMatch.description,
          parts: userMatch.parts || [],
          damage: userMatch.damage,
          actionType: userMatch.actionType,
          isReaction: userMatch.isReaction,
          range: userMatch.range,
          area: userMatch.area,
          duration: userMatch.duration,
          attackMode: userMatch.attackMode,
          image_id: userMatch.image_id,
          image_url: userMatch.image_url,
          composition: userMatch.composition,
        }
      : officialMatch
        ? {
            name: officialMatch.name ?? refName,
            description: officialMatch.description,
            parts: officialMatch.parts ?? [],
            damage: officialMatch.damage,
            actionType: officialMatch.actionType,
            isReaction: officialMatch.isReaction,
            range: officialMatch.range,
            area: officialMatch.area,
            duration: officialMatch.duration,
            attackMode: officialMatch.attackMode,
            image_id: officialMatch.image_id,
            image_url: officialMatch.image_url,
            composition: officialMatch.composition,
          }
        : null;

    const baseName = enriched?.name || refName;
    const baseDescription = enriched?.description ?? ref.description;
    const parts: SavedPartRef[] = enriched?.parts ?? ref.parts ?? [];
    const damage = enriched?.damage ?? ref.damageValue ?? ref.damage;
    const imageRecord = creatureRowImageRecord(
      enriched,
      ref as { image_id?: string | null | undefined; image_url?: string | null | undefined },
    );
    const hasObjectParts = parts.some((part) => typeof part !== 'string');
    const hasCreatorMechanics = !!(
      ref.actionType ||
      ref.rangeValue ||
      ref.areaValue ||
      ref.durationValue ||
      ref.damageValue ||
      structuredMechanic(ref.range) ||
      structuredMechanic(ref.area) ||
      structuredMechanic(ref.duration)
    );
    const canRecompute = !!enriched || hasObjectParts || !!ref.composition || hasCreatorMechanics;

    if (!canRecompute) {
      return {
        id: `${creature.id}-power-${refId ?? idx}`,
        name: baseName,
        description: baseDescription,
        thumbnail: resolveListRowThumbnail('power', imageRecord, baseName),
        actionType: ref.action,
        damage: typeof ref.damage === 'string' ? ref.damage : undefined,
        area: typeof ref.area === 'string' ? ref.area : undefined,
        duration: typeof ref.duration === 'string' ? ref.duration : undefined,
        energyCost: finalizePowerEnergy(ref.energy ?? 0),
        innate: ref.innate,
      };
    }

    const derived = derivePowerDisplay(
      libraryItemToPowerDocument({
        name: baseName,
        description: baseDescription,
        parts: enriched ? enriched.parts : objectPartsOnly(parts),
        damage: enriched ? enriched.damage : Array.isArray(damage) ? damage : undefined,
        actionType: enriched?.actionType ?? ref.actionType,
        isReaction: enriched?.isReaction ?? ref.isReaction,
        range: enriched?.range ?? ref.rangeValue ?? structuredMechanic(ref.range),
        area: enriched?.area ?? ref.areaValue ?? structuredMechanic(ref.area),
        duration: enriched?.duration ?? ref.durationValue ?? structuredMechanic(ref.duration),
        attackMode: enriched?.attackMode,
        composition: enriched?.composition ?? ref.composition,
      }),
      powerPartsDb,
    );
    const composition = derived.composition;

    const partsChips = partsToChips(parts, powerPartsDb);
    const partsSection = partsProficienciesSection(partsChips, 'power');
    const damageStr =
      (composition ? composedPowerDamageLabel(composition) : '') ||
      formatPowerDamage(Array.isArray(damage) ? damage : undefined) ||
      (typeof ref.damage === 'string' ? ref.damage : undefined);
    const rangeValue =
      derived.range && derived.range !== '-'
        ? derived.range
        : typeof ref.range === 'string'
          ? ref.range
          : undefined;
    const categories = withDamageCategory(
      derivePartCategories(
        composition ? composedPowerSavedParts(composition) : objectPartsOnly(parts),
        powerPartsDb,
      ),
      powerHasDamageCategory(
        composition
          ? composedPowerCategoryDamage(composition)
          : Array.isArray(damage)
            ? damage
            : undefined,
      ),
    );
    const categoryText = formatPartCategoriesColumn(categories);
    const tp = derived.tp;
    const variantsSection = powerVariantsDetailSection(composition);
    const detailSections = glrSurfaceDetailSections(
      'creature-stat-block-power',
      {
        category: categoryText && categoryText !== '—' ? categoryText : undefined,
        range: rangeValue,
        trainingPoints: tp > 0 ? tp : undefined,
      },
      [...(partsSection ? [partsSection] : []), ...(variantsSection ? [variantsSection] : [])],
    );

    return {
      id: `${creature.id}-power-${refId ?? idx}`,
      name: baseName,
      description: composition
        ? withPowerReverseNote(baseDescription, composition)
        : baseDescription,
      thumbnail: resolveListRowThumbnail('power', imageRecord, baseName),
      actionType: derived.actionType || ref.action,
      damage: damageStr,
      area: derived.area || (typeof ref.area === 'string' ? ref.area : undefined),
      duration: derived.duration || (typeof ref.duration === 'string' ? ref.duration : undefined),
      energyCost: derived.energy,
      innate: ref.innate,
      detailSections: detailSections.length > 0 ? detailSections : undefined,
    };
  });
}

export function buildTechniquesForDisplay(
  creature: CreatureData,
  userTechniques: LibraryTechniqueLike[],
  officialTechniques: LibraryTechnique[],
  techniquePartsDb: TechniquePart[],
): EntityTechniqueRow[] {
  const refs = Array.isArray(creature.techniques) ? creature.techniques : [];
  if (refs.length === 0) return [];

  const userIndexes = buildLibraryItemIndexes<LibraryTechniqueLike>(userTechniques, 'user');
  const officialIndexes = buildLibraryItemIndexes<LibraryTechnique>(officialTechniques, 'official');

  return refs.map((ref, idx): EntityTechniqueRow => {
    const refId = (ref as { id?: string | undefined }).id;
    const refName = ref.name;

    const userMatch = resolveLibraryItemMatch(refId, refName, userIndexes);
    const officialMatch = resolveLibraryItemMatch(refId, refName, officialIndexes);

    const enriched = userMatch
      ? {
          name: userMatch.name,
          description: userMatch.description,
          parts: userMatch.parts || [],
          damage: userMatch.damage,
          weapon: userMatch.weapon,
          actionType: userMatch.actionType,
          isReaction: userMatch.isReaction,
          image_id: userMatch.image_id,
          image_url: userMatch.image_url,
        }
      : officialMatch
        ? {
            name: officialMatch.name ?? refName,
            description: officialMatch.description,
            parts: officialMatch.parts ?? [],
            damage: officialMatch.damage,
            weapon: officialMatch.weapon,
            actionType: officialMatch.actionType,
            isReaction: officialMatch.isReaction,
            image_id: officialMatch.image_id,
            image_url: officialMatch.image_url,
          }
        : null;

    const baseName = enriched?.name || refName;
    const baseDescription = enriched?.description ?? ref.description;
    const parts: SavedPartRef[] = enriched?.parts ?? ref.parts ?? [];
    const damage = enriched?.damage ?? ref.damage;
    const imageRecord = creatureRowImageRecord(
      enriched,
      ref as { image_id?: string | null | undefined; image_url?: string | null | undefined },
    );
    const hasObjectParts = parts.some((part) => typeof part !== 'string');
    // A library match or saved parts can be priced. A creature-only snapshot
    // (no parts) keeps the stored Energy, Attack, and Training Pts.
    const canRecompute = !!enriched || hasObjectParts;

    if (!canRecompute) {
      const storedDamage = typeof ref.damage === 'string' ? ref.damage : undefined;
      const storedSections = glrSurfaceDetailSections('creature-stat-block-technique', {
        damage: storedDamage,
      });
      return {
        id: `${creature.id}-tech-${refId ?? idx}`,
        name: baseName,
        description: baseDescription,
        thumbnail: resolveListRowThumbnail('technique', imageRecord, baseName),
        actionType: ref.action,
        energyCost: finalizePowerEnergy(ref.energy ?? 0),
        weaponName: ref.weapon,
        tp: ref.tp,
        detailSections: storedSections.length > 0 ? storedSections : undefined,
      };
    }

    const derived = deriveTechniqueDisplay(
      {
        name: baseName,
        description: baseDescription,
        parts: objectPartsOnly(parts),
        damage: Array.isArray(damage) ? damage[0] : undefined,
        weapon: enriched?.weapon,
        actionType: enriched?.actionType,
        isReaction: enriched?.isReaction,
      },
      techniquePartsDb,
    );

    const partsChips = partsToChips(parts, techniquePartsDb, 'technique');
    const partsSection = partsProficienciesSection(partsChips, 'technique');
    const damageStr =
      derived.damageStr !== '-'
        ? derived.damageStr
        : typeof ref.damage === 'string'
          ? ref.damage
          : undefined;
    const categories = derivePartCategories(objectPartsOnly(parts), techniquePartsDb);
    const categoryText = formatPartCategoriesColumn(categories);
    const detailSections = glrSurfaceDetailSections(
      'creature-stat-block-technique',
      {
        category: categoryText && categoryText !== '—' ? categoryText : undefined,
        damage: damageStr,
      },
      partsSection ? [partsSection] : undefined,
    );
    return {
      id: `${creature.id}-tech-${refId ?? idx}`,
      name: baseName,
      description: baseDescription,
      thumbnail: resolveListRowThumbnail('technique', imageRecord, baseName),
      actionType: derived.actionType,
      energyCost: derived.energy,
      weaponName: derived.weaponName || ref.weapon,
      tp: derived.tp ?? ref.tp,
      detailSections: detailSections.length > 0 ? detailSections : undefined,
    };
  });
}

type CreatureSkillRow = {
  id?: string | undefined;
  name: string;
  value: number;
  proficient: boolean;
  baseSkillId?: string | undefined;
  isSubSkill?: boolean | undefined;
};

export function buildSkillRows(
  creature: CreatureData,
  creatureSkills: CreatureSkillRow[],
  skillsDb: SkillDbEntry[],
): Array<{
  key: string;
  rowId: string;
  name: string;
  description?: string | undefined;
  abilityAbbr: string;
  bonus: number;
}> {
  const listed = creatureSkills.filter(isListedSavedCreatureSkill);
  return listed.map((s, idx) => {
    const def = skillsDb.find(
      (d) =>
        (s.id != null && String(d.id) === String(s.id)) ||
        (d.name != null && d.name.toLowerCase() === s.name.toLowerCase()),
    );
    const linked = def?.ability ?? '';
    const abilityKeys = String(linked)
      .split(',')
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean) as AbilityName[];
    const chosen =
      abilityKeys.length > 0
        ? abilityKeys
            .map((k) => ({ k, v: getAbilityValue(creature.abilities ?? {}, k) }))
            .sort((a, b) => b.v - a.v)[0]?.k
        : undefined;

    const baseSkillIdFromRow =
      'baseSkillId' in s && s.baseSkillId != null && String(s.baseSkillId) !== ''
        ? s.baseSkillId
        : undefined;
    const baseSkillIdRaw =
      baseSkillIdFromRow ??
      (def
        ? codexSpecificBaseSkillId(def.base_skill_id) ??
          (def.base_skill_id != null && Number(def.base_skill_id) !== 0
            ? def.base_skill_id
            : undefined)
        : undefined);
    const isSubSkill =
      ('isSubSkill' in s && s.isSubSkill === true) ||
      (baseSkillIdRaw != null && String(baseSkillIdRaw) !== '' && Number(baseSkillIdRaw) !== 0) ||
      (def ? isCodexSubSkill(def) : false);

    let parent: CreatureSkillRow | undefined;
    if (isSubSkill && baseSkillIdRaw != null) {
      const baseDef = skillsDb.find((d) => String(d.id) === String(baseSkillIdRaw));
      parent = baseDef
        ? creatureSkills.find(
            (p) =>
              (p.id != null && String(p.id) === String(baseDef.id)) ||
              String(p.name ?? '').toLowerCase() === String(baseDef.name ?? '').toLowerCase(),
          )
        : undefined;
    }

    const bonus = isSubSkill
      ? calculateSubSkillBonusWithProficiency(
          linked,
          s.value ?? 0,
          parent?.value ?? 0,
          parent ? parent.proficient !== false : false,
          creature.abilities as Abilities,
          s.proficient !== false,
          chosen,
        )
      : calculateSkillBonusWithProficiency(
          linked,
          s.value ?? 0,
          creature.abilities as Abilities,
          s.proficient !== false,
          chosen,
        );

    return {
      key: `${creature.id}-skill-${s.name}-${idx}`,
      rowId: `${creature.id}-skill-${idx}`,
      name: s.name,
      description: def?.description || undefined,
      abilityAbbr: chosen ? ABILITY_ABBR[chosen] : '-',
      bonus,
    };
  });
}
