'use client';

import { useCallback, useEffect, useState } from 'react';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { normalizeId } from '@/lib/utils';
import {
  applyInnateSelection,
  innateSelectionWarnMessage,
  resolveLibraryItem,
  type GuidedPathLibraryRow,
} from '@/lib/guided-creator/powers-techniques-step-helpers';

type PowersTechniquesSelectionArgs = {
  draft: GuidedDraft;
  updateDraft: (patch: Partial<GuidedDraft>) => void;
  isTechniques: boolean;
  showInnateTrack: boolean;
  isLoading: boolean;
  pathData: unknown;
  lookup: Map<string, GuidedPathLibraryRow>;
  allOptionIds: string[];
  innateRecommendedIds: string[];
  selectedIds: string[];
  selectedInnateIds: string[];
  loadoutTpSpent: number;
  loadoutTpLimit: number;
  regularTpSpent: number;
  innateTpSpent: number;
  /**
   * TP already spent on tracks that are not the current inner screen
   * (e.g. techniques while picking powers). Shared budget (TASK-756).
   */
  siblingTpSpent?: number | undefined;
  innateEnergyMax: number;
  innateThreshold: number;
  resolveTpCost: (id: string) => number;
  resolveEnergy: (id: string) => number | undefined;
};

export function usePowersTechniquesSelection({
  draft,
  updateDraft,
  isTechniques,
  showInnateTrack,
  lookup,
  loadoutTpSpent,
  loadoutTpLimit,
  siblingTpSpent = 0,
  innateEnergyMax,
  innateThreshold,
  resolveTpCost,
  resolveEnergy,
}: PowersTechniquesSelectionArgs) {
  const [budgetMessage, setBudgetMessage] = useState<string | null>(null);

  const isSelectedId = useCallback(
    (id: string, pool: string[]) => {
      const key = String(id).toLowerCase();
      if (pool.some((x) => String(x).toLowerCase() === key)) return true;
      const resolved = resolveLibraryItem(id, lookup);
      if (!resolved) return false;
      const canonical = String(resolved.id ?? resolved.name ?? '').toLowerCase();
      const nameKey = String(resolved.name ?? '').toLowerCase();
      return pool.some((x) => {
        const sx = String(x).toLowerCase();
        if (sx === canonical || (nameKey && sx === nameKey)) return true;
        const other = resolveLibraryItem(x, lookup);
        return Boolean(other && other === resolved);
      });
    },
    [lookup],
  );

  const removeSelectedAlias = useCallback(
    (ids: string[], id: string) => {
      const resolved = resolveLibraryItem(id, lookup);
      const key = String(id).toLowerCase();
      const canonical = resolved ? String(resolved.id ?? resolved.name ?? '').toLowerCase() : key;
      const nameKey = resolved ? String(resolved.name ?? '').toLowerCase() : '';
      return ids.filter((x) => {
        const sx = String(x).toLowerCase();
        if (sx === key || sx === canonical || (nameKey && sx === nameKey)) return false;
        const other = resolveLibraryItem(x, lookup);
        return !(resolved && other && other === resolved);
      });
    },
    [lookup],
  );

  /** Keep innate vs regular exclusive if both lists somehow share a pick. */
  useEffect(() => {
    if (!showInnateTrack || draft.innatePowerIds.length === 0 || draft.powerIds.length === 0) {
      return;
    }
    const nextRegular = draft.powerIds.filter(
      (pid) =>
        !draft.innatePowerIds.some(
          (iid) =>
            normalizeId(pid) === normalizeId(iid) ||
            isSelectedId(pid, [iid]) ||
            isSelectedId(iid, [pid]),
        ),
    );
    if (nextRegular.length === draft.powerIds.length) return;
    updateDraft({ powerIds: nextRegular });
  }, [showInnateTrack, draft.innatePowerIds, draft.powerIds, isSelectedId, updateDraft]);

  const toggleRegularId = useCallback(
    (id: string) => {
      const key = String(id);
      setBudgetMessage(null);
      if (isTechniques) {
        if (isSelectedId(key, draft.techniqueIds)) {
          updateDraft({ techniqueIds: removeSelectedAlias(draft.techniqueIds, key) });
          return;
        }
        updateDraft({ techniqueIds: [...draft.techniqueIds, key] });
        return;
      }

      if (isSelectedId(key, draft.powerIds)) {
        updateDraft({ powerIds: removeSelectedAlias(draft.powerIds, key) });
        return;
      }
      const nextInnate = isSelectedId(key, draft.innatePowerIds)
        ? removeSelectedAlias(draft.innatePowerIds, key)
        : draft.innatePowerIds;
      updateDraft({ powerIds: [...draft.powerIds, key], innatePowerIds: nextInnate });
    },
    [
      draft.techniqueIds,
      draft.powerIds,
      draft.innatePowerIds,
      isTechniques,
      updateDraft,
      isSelectedId,
      removeSelectedAlias,
    ],
  );

  const toggleInnateId = useCallback(
    (id: string) => {
      const key = String(id);
      setBudgetMessage(null);
      if (isSelectedId(key, draft.innatePowerIds)) {
        updateDraft({ innatePowerIds: removeSelectedAlias(draft.innatePowerIds, key) });
        return;
      }
      const regularTp = draft.powerIds.reduce((sum, x) => sum + resolveTpCost(x), 0);
      const applied = applyInnateSelection({
        selectedIds: draft.innatePowerIds,
        id: key,
        energyOf: resolveEnergy,
        tpOf: resolveTpCost,
        threshold: innateThreshold,
        energyMax: innateEnergyMax,
        otherTpSpent: loadoutTpSpent + siblingTpSpent + regularTp,
        tpLimit: loadoutTpLimit,
      });
      setBudgetMessage(applied.warn ? innateSelectionWarnMessage(applied.warn) : null);
      const nextRegular = isSelectedId(key, draft.powerIds)
        ? removeSelectedAlias(draft.powerIds, key)
        : draft.powerIds;
      updateDraft({
        innatePowerIds: applied.nextIds,
        powerIds: nextRegular,
      });
    },
    [
      draft.innatePowerIds,
      draft.powerIds,
      innateThreshold,
      innateEnergyMax,
      resolveEnergy,
      resolveTpCost,
      loadoutTpSpent,
      loadoutTpLimit,
      siblingTpSpent,
      isSelectedId,
      removeSelectedAlias,
      updateDraft,
    ],
  );

  const handleL2Confirm = useCallback(
    (ids: string[], l2Modal: 'regular' | 'innate' | null) => {
      if (l2Modal === 'innate') {
        const nextRegular = draft.powerIds.filter(
          (pid) => !ids.some((iid) => isSelectedId(iid, [pid]) || isSelectedId(pid, [iid])),
        );
        updateDraft({ innatePowerIds: ids, powerIds: nextRegular });
        return;
      }
      if (isTechniques) {
        updateDraft({ techniqueIds: ids });
        return;
      }
      const nextInnate = draft.innatePowerIds.filter(
        (iid) => !ids.some((pid) => isSelectedId(pid, [iid]) || isSelectedId(iid, [pid])),
      );
      updateDraft({ powerIds: ids, innatePowerIds: nextInnate });
    },
    [isTechniques, draft.powerIds, draft.innatePowerIds, updateDraft, isSelectedId],
  );

  return {
    budgetMessage,
    isSelectedId,
    toggleRegularId,
    toggleInnateId,
    handleL2Confirm,
  };
}

export { useGuidedCombatSeed } from '../use-guided-combat-seed';
