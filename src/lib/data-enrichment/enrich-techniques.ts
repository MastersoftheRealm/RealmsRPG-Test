import type { CharacterTechnique } from '@/types';
import type { UserTechnique } from '@/hooks/use-user-library';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { deriveTechniqueDisplay } from '@/lib/calculators';
import { deriveEmpoweredTechniqueDisplay } from '@/lib/library/empowered-technique-display';
import { dedupeEntityRefs, dedupeSavedParts } from '@/lib/game/dedupe-saved-parts';
import { findByIdOrName } from '@/lib/utils';
import { enrichedRefId } from './enriched-id';
import type { EnrichedTechnique } from './types';

/**
 * Enrich character techniques with full data from the user and public libraries.
 * Id wins across both libraries; a name-only tie keeps the user row.
 * Uses deriveTechniqueDisplay to calculate stamina cost, action type, etc.
 */
export function enrichTechniques(
  characterTechniques: CharacterTechnique[] | undefined,
  userTechniqueLibrary: UserTechnique[],
  techniquePartsDb: TechniquePart[] = [],
  publicTechniqueLibrary?: UserTechnique[],
  powerPartsDb: PowerPart[] = [],
): EnrichedTechnique[] {
  if (!characterTechniques || characterTechniques.length === 0) return [];

  const uniqueTechniques = dedupeEntityRefs(characterTechniques);
  return uniqueTechniques.map((charTech) => {
    const name = typeof charTech === 'string' ? charTech : charTech.name;

    const libraryItem = findByIdOrName(
      [...userTechniqueLibrary, ...(publicTechniqueLibrary ?? [])],
      charTech,
    );

    if (libraryItem) {
      const isEmpowered =
        libraryItem.empoweredTechnique === true ||
        libraryItem.empowered_technique === true ||
        (libraryItem.power != null && libraryItem.technique != null);
      const empoweredDisplay = isEmpowered
        ? deriveEmpoweredTechniqueDisplay(libraryItem, powerPartsDb, techniquePartsDb)
        : null;
      // Extract first damage object if damage is an array
      const damageObj =
        Array.isArray(libraryItem.damage) && libraryItem.damage.length > 0
          ? libraryItem.damage[0]
          : undefined;

      // Use deriveTechniqueDisplay to calculate all display values including cost
      const displayData = deriveTechniqueDisplay(
        {
          name: libraryItem.name,
          description: libraryItem.description,
          parts: libraryItem.parts || [],
          attackMode: (libraryItem as { attackMode?: unknown | undefined }).attackMode as never,
          weaponName: (libraryItem as { weaponName?: string | undefined }).weaponName,
          weapon: libraryItem.weapon,
          damage: damageObj,
        },
        techniquePartsDb,
      );

      return {
        id: enrichedRefId(charTech, libraryItem.id),
        name: libraryItem.name,
        description: libraryItem.description || '',
        parts: dedupeSavedParts(libraryItem.parts || []).map((part) => ({
          id: String(part.id || ''),
          name: part.name || '',
          op_1_lvl: part.op_1_lvl,
          op_2_lvl: part.op_2_lvl,
          op_3_lvl: part.op_3_lvl,
        })),
        libraryItem,
        // Calculated display fields from deriveTechniqueDisplay
        cost: empoweredDisplay ? empoweredDisplay.energy : displayData.energy,
        tp: empoweredDisplay ? empoweredDisplay.tp : displayData.tp,
        actionType: displayData.actionType,
        weaponName: displayData.weaponName,
        damageStr: displayData.damageStr,
      };
    }

    // Not found in library - return placeholder
    return {
      id: typeof charTech === 'object' ? String(charTech.id || '') : name,
      name,
      description: 'Technique not found in your library',
      notInLibrary: true,
    };
  });
}
