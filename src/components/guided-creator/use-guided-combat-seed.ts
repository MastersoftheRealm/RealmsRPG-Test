'use client';

import { useEffect, useMemo } from 'react';
import {
  useEquipment,
  useGameRules,
  useItemProperties,
  useOfficialLibrary,
  usePowerParts,
  useTechniqueParts,
  useUserItems,
  useUserPowers,
  useUserTechniques,
} from '@/hooks';
import {
  GUIDED_SUBSTEP_ORDER,
  useGuidedCreatorStore,
  type GuidedDraft,
} from '@/stores/guided-creator-store';
import { useGuidedPathData } from './use-guided-path-data';
import { mergeLibraryBySource } from '@/lib/library/source-scope';
import {
  buildLookup,
  collectPathCombatOptionIds,
  libraryItemHasResolvableParts,
  pickInnateFillIds,
  resolveLibraryItem,
  seedGuidedCombatIds,
} from '@/lib/guided-creator/powers-techniques-step-helpers';
import {
  resolvePowerTechniqueEnergy,
  resolvePowerTechniqueTpCost,
} from '@/lib/guided-creator/power-technique-display';
import { computeGuidedRequiredTrainingSpent } from '@/lib/guided-creator/build-character';
import { resolvePowersPhaseVisibility } from '@/lib/guided-creator/powers-phase-nav';
import { useGuidedProficiencyContext } from '@/lib/guided-creator/guided-proficiency-context';
import { useGuidedEquipmentCatalog } from '@/hooks/use-guided-equipment-catalog';
import { resolveItemTrainingPoints } from '@/lib/guided-creator/loadout-tp';
import { calculateArchetypeProgression } from '@/lib/game/formulas';
import { ARCHETYPE_CONFIGS } from '@/lib/game/constants';
import { normalizeId } from '@/lib/utils';

const LOADOUT_SUBSTEP_INDEX = GUIDED_SUBSTEP_ORDER.indexOf('loadout');

function flattenLoadoutRefs(draft: GuidedDraft) {
  return [...draft.armaments, ...draft.equipment];
}

function applyWorkingDraft(base: GuidedDraft, partial: Partial<GuidedDraft>): GuidedDraft {
  return { ...base, ...partial };
}

/**
 * One-time combat soft-seed (innate, powers, techniques) while Loadout+ is active,
 * after catalog pricing is ready. Guard is stored on the draft per path id.
 */
export function useGuidedCombatSeed() {
  const { currentSubStep, draft, updateDraft } = useGuidedCreatorStore();
  const { pathData, isLoading: pathLoading } = useGuidedPathData();

  const { data: officialItems = [], isLoading: officialItemsLoading } = useOfficialLibrary('items');
  const { data: officialPowers = [], isLoading: powersLoading } = useOfficialLibrary('powers');
  const { data: officialTechniques = [], isLoading: techniquesLoading } =
    useOfficialLibrary('techniques');
  const { data: userPowers = [], isLoading: userPowersLoading } = useUserPowers();
  const { data: userTechniques = [], isLoading: userTechniquesLoading } = useUserTechniques();
  const { data: userItems = [], isLoading: userItemsLoading } = useUserItems();
  const { data: codexEquipment = [], isLoading: codexLoading } = useEquipment();
  const { data: itemProperties = [], isLoading: itemPropertiesLoading } = useItemProperties();
  const { data: powerPartsDb = [], isLoading: powerPartsLoading } = usePowerParts();
  const { data: techniquePartsDb = [], isLoading: techniquePartsLoading } = useTechniqueParts();
  useGameRules();

  const subStepIndex = GUIDED_SUBSTEP_ORDER.indexOf(currentSubStep);
  const pastLoadout = subStepIndex >= LOADOUT_SUBSTEP_INDEX && LOADOUT_SUBSTEP_INDEX >= 0;

  const { tpSummary, allOfficial } = useGuidedEquipmentCatalog(
    draft,
    officialItems,
    codexEquipment,
    {
      userItems,
      source: 'public',
    },
  );

  const powerLibraryItems = useMemo(
    () => mergeLibraryBySource('public', officialPowers, userPowers),
    [officialPowers, userPowers],
  );
  const techniqueLibraryItems = useMemo(
    () => mergeLibraryBySource('public', officialTechniques, userTechniques),
    [officialTechniques, userTechniques],
  );

  const powerLookup = useMemo(() => buildLookup(powerLibraryItems), [powerLibraryItems]);
  const techniqueLookup = useMemo(
    () => buildLookup(techniqueLibraryItems),
    [techniqueLibraryItems],
  );

  const guidedProfCtx = useGuidedProficiencyContext({
    officialPowers,
    officialTechniques,
    officialItems,
    userItems,
    codexEquipment,
    powerPartsDb,
    techniquePartsDb,
    itemPropertiesDb: itemProperties,
  });

  const visibility = useMemo(
    () => resolvePowersPhaseVisibility(draft.archetypeType),
    [draft.archetypeType],
  );

  const innateProgression = useMemo(() => {
    const type = draft.archetypeType;
    const cfg = type ? ARCHETYPE_CONFIGS[type] : null;
    const martProf = cfg?.proficiency.martial ?? 0;
    const powProf = cfg?.proficiency.power ?? 0;
    return calculateArchetypeProgression(1, martProf, powProf);
  }, [draft.archetypeType]);

  const innateEnergyMax = visibility.includeInnate ? innateProgression.innateEnergy : 0;
  const innateThreshold = visibility.includeInnate ? innateProgression.innateThreshold : 0;

  const catalogsLoading =
    pathLoading ||
    officialItemsLoading ||
    powersLoading ||
    techniquesLoading ||
    userPowersLoading ||
    userTechniquesLoading ||
    userItemsLoading ||
    codexLoading ||
    itemPropertiesLoading ||
    powerPartsLoading ||
    techniquePartsLoading;

  useEffect(() => {
    if (!pastLoadout) return;
    const pathId = draft.archetypePathId;
    if (!pathId || pathData == null) return;

    if (draft.guidedCombatSeedPathId === pathId) return;

    if (catalogsLoading) return;

    const hasManualPicks =
      draft.innatePowerIds.length > 0 || draft.powerIds.length > 0 || draft.techniqueIds.length > 0;
    if (hasManualPicks) {
      updateDraft({ guidedCombatSeedPathId: pathId });
      return;
    }

    for (const ref of flattenLoadoutRefs(draft)) {
      const tp = resolveItemTrainingPoints(ref.id, allOfficial, codexEquipment, itemProperties);
      if (tp === null) return;
    }

    let working = draft;
    const patch: Partial<GuidedDraft> = {};
    const tpLimit = tpSummary.limit;

    const commit = (partial: Partial<GuidedDraft>) => {
      Object.assign(patch, partial);
      working = applyWorkingDraft(working, partial);
    };

    const resolvePowerTp = (id: string) => {
      const raw = resolveLibraryItem(id, powerLookup);
      return resolvePowerTechniqueTpCost('powers', raw, powerPartsDb, techniquePartsDb);
    };
    const resolveTechniqueTp = (id: string) => {
      const raw = resolveLibraryItem(id, techniqueLookup);
      return resolvePowerTechniqueTpCost('techniques', raw, powerPartsDb, techniquePartsDb);
    };
    const resolveInnateEnergy = (id: string) => {
      const raw = resolveLibraryItem(id, powerLookup);
      return resolvePowerTechniqueEnergy('powers', raw, powerPartsDb, techniquePartsDb);
    };

    const innateRecommended = (pathData.level1?.innatePowers ?? []).map(String);

    if (visibility.includeInnate && working.innatePowerIds.length === 0) {
      if (innateRecommended.length > 0 && innateEnergyMax > 0) {
        for (const id of innateRecommended) {
          const row = resolveLibraryItem(id, powerLookup);
          if (!row) return;
          if (!libraryItemHasResolvableParts('powers', row, powerPartsDb, techniquePartsDb)) {
            return;
          }
        }
        const regularKeys = new Set(working.powerIds.map((id) => normalizeId(id)));
        const innatePool = innateRecommended.filter((id) => !regularKeys.has(normalizeId(id)));
        const spentBefore = computeGuidedRequiredTrainingSpent(working, guidedProfCtx);
        const innateSeed = pickInnateFillIds(
          innatePool,
          resolveInnateEnergy,
          resolvePowerTp,
          innateThreshold,
          innateEnergyMax,
          spentBefore,
          tpLimit,
        );
        if (innateSeed.length > 0) {
          commit({ innatePowerIds: innateSeed });
        }
      }
    }

    if (visibility.includePowers && working.powerIds.length === 0) {
      const allPowerIds = collectPathCombatOptionIds(pathData, 'powers');
      const innateKeys = new Set(innateRecommended.map((id) => normalizeId(id)));
      const regularPool = allPowerIds.filter((id) => !innateKeys.has(normalizeId(id)));
      if (regularPool.length > 0) {
        const spentBefore = computeGuidedRequiredTrainingSpent(working, guidedProfCtx);
        const powerSeed = seedGuidedCombatIds(
          regularPool,
          'powers',
          powerLookup,
          powerPartsDb,
          techniquePartsDb,
          resolvePowerTp,
          spentBefore,
          tpLimit,
        );
        if (powerSeed === null) return;
        if (powerSeed.length > 0) {
          commit({ powerIds: powerSeed });
        }
      }
    }

    if (visibility.includeTechniques && working.techniqueIds.length === 0) {
      const allTechniqueIds = collectPathCombatOptionIds(pathData, 'techniques');
      if (allTechniqueIds.length > 0) {
        const spentBefore = computeGuidedRequiredTrainingSpent(working, guidedProfCtx);
        const techniqueSeed = seedGuidedCombatIds(
          allTechniqueIds,
          'techniques',
          techniqueLookup,
          powerPartsDb,
          techniquePartsDb,
          resolveTechniqueTp,
          spentBefore,
          tpLimit,
        );
        if (techniqueSeed === null) return;
        if (techniqueSeed.length > 0) {
          commit({ techniqueIds: techniqueSeed });
        }
      }
    }

    updateDraft({ ...patch, guidedCombatSeedPathId: pathId });
  }, [
    pastLoadout,
    draft,
    pathData,
    catalogsLoading,
    updateDraft,
    allOfficial,
    codexEquipment,
    itemProperties,
    tpSummary.limit,
    guidedProfCtx,
    visibility.includeInnate,
    visibility.includePowers,
    visibility.includeTechniques,
    powerLookup,
    techniqueLookup,
    powerPartsDb,
    techniquePartsDb,
    innateEnergyMax,
    innateThreshold,
  ]);
}
