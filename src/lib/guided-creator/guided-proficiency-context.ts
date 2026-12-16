/**
 * Shared BuildGuidedCharacterContext inputs for guided TP pool counters.
 */

import { useMemo } from 'react';
import { mergeLibraryBySource } from '@/lib/library/source-scope';
import type { BuildGuidedCharacterContext } from '@/lib/guided-creator/build-character';
import type { CodexEquipmentItem } from '@/types/codex';
import type { LibraryItem, LibraryPower, LibraryTechnique } from '@/types/library';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import type { CodexItemProperty } from '@/types/codex';

export function useGuidedProficiencyContext(input: {
  officialPowers: LibraryPower[];
  officialTechniques: LibraryTechnique[];
  officialItems: LibraryItem[];
  userItems: LibraryItem[];
  codexEquipment: CodexEquipmentItem[];
  powerPartsDb: PowerPart[];
  techniquePartsDb: TechniquePart[];
  itemPropertiesDb: CodexItemProperty[];
}): BuildGuidedCharacterContext {
  const {
    officialPowers,
    officialTechniques,
    officialItems,
    userItems,
    codexEquipment,
    powerPartsDb,
    techniquePartsDb,
    itemPropertiesDb,
  } = input;

  return useMemo(
    () => ({
      officialPowers,
      officialTechniques,
      officialItems: mergeLibraryBySource('all', officialItems, userItems),
      codexEquipment,
      powerPartsDb,
      techniquePartsDb,
      itemPropertiesDb,
    }),
    [
      officialPowers,
      officialTechniques,
      officialItems,
      userItems,
      codexEquipment,
      powerPartsDb,
      techniquePartsDb,
      itemPropertiesDb,
    ],
  );
}
