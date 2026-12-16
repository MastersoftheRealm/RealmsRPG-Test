// @vitest-environment happy-dom

import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { useGuidedCreatorStore } from '@/stores/guided-creator-store';
import { useGuidedCombatSeed } from './use-guided-combat-seed';
import type { LibraryTechnique } from '@/types/library';
import type { TechniquePart } from '@/hooks/codex-types';

const techniquePart: TechniquePart = {
  id: '7001',
  name: 'Martial Part',
  description: '',
  category: 'martial',
  base_tp: 4,
  op_1_tp: 0,
  op_2_tp: 0,
  op_3_tp: 0,
  base_en: 0,
  op_1_en: 0,
  op_2_en: 0,
  op_3_en: 0,
  percentage: false,
};

const pricedTechnique = (id: string): LibraryTechnique => ({
  id,
  docId: id,
  name: id,
  parts: [{ id: Number(techniquePart.id), name: techniquePart.name, op_1_lvl: 0 }],
});

const unpricedTechnique = (id: string): LibraryTechnique => ({
  id,
  docId: id,
  name: id,
  parts: [{ id: 99999, name: 'Missing Part', op_1_lvl: 0 }],
});

vi.mock('./use-guided-path-data', () => ({
  useGuidedPathData: () => ({
    pathData: {
      level1: {
        techniques: ['t-one', 't-two', 't-three'],
        powers: [],
        innatePowers: [],
        skills: [],
      },
    },
    isLoading: false,
  }),
}));

vi.mock('@/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks')>();
  return {
    ...actual,
    useOfficialLibrary: (kind: string) => {
      if (kind === 'techniques') {
        return {
          data: [
            pricedTechnique('t-one'),
            unpricedTechnique('t-two'),
            unpricedTechnique('t-three'),
          ],
          isLoading: false,
        };
      }
      return { data: [], isLoading: false };
    },
    useUserPowers: () => ({ data: [], isLoading: false }),
    useUserTechniques: () => ({ data: [], isLoading: false }),
    useUserItems: () => ({ data: [], isLoading: false }),
    useEquipment: () => ({ data: [], isLoading: false }),
    useItemProperties: () => ({ data: [], isLoading: false }),
    usePowerParts: () => ({ data: [], isLoading: false }),
    useTechniqueParts: () => ({ data: [techniquePart], isLoading: false }),
    useGameRules: () => ({
      rules: actual.getGameRulesFallback(),
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    }),
  };
});

vi.mock('@/hooks/use-guided-equipment-catalog', () => ({
  useGuidedEquipmentCatalog: () => ({
    tpSummary: { spent: 0, limit: 25, remaining: 25 },
    allOfficial: [],
  }),
}));

function seedReadyDraft(overrides: Partial<GuidedDraft> = {}): Partial<GuidedDraft> {
  return {
    archetypePathId: 'warrior-path',
    archetypeType: 'martial',
    mart_abil: 'strength',
    guidedCombatSeedPathId: null,
    innatePowerIds: [],
    powerIds: [],
    techniqueIds: [],
    armaments: [],
    equipment: [],
    abilities: {
      strength: 2,
      vitality: 0,
      agility: 0,
      intelligence: 0,
      acuity: 0,
      charisma: 0,
    },
    ...overrides,
  };
}

describe('useGuidedCombatSeed', () => {
  beforeEach(() => {
    const base = useGuidedCreatorStore.getState().draft;
    useGuidedCreatorStore.setState({
      currentSubStep: 'loadout',
      draft: { ...base, ...seedReadyDraft() },
    });
  });

  it('does not seed when any recommended technique is unpriced (missing part def)', async () => {
    renderHook(() => useGuidedCombatSeed());
    await waitFor(() => {
      expect(useGuidedCreatorStore.getState().draft.guidedCombatSeedPathId).toBeNull();
    });
    expect(useGuidedCreatorStore.getState().draft.techniqueIds).toEqual([]);
  });

  it('does not reseed techniques after the player cleared them and the hook remounts', async () => {
    const base = useGuidedCreatorStore.getState().draft;
    useGuidedCreatorStore.setState({
      currentSubStep: 'loadout',
      draft: {
        ...base,
        ...seedReadyDraft({
          guidedCombatSeedPathId: 'warrior-path',
          techniqueIds: [],
        }),
      },
    });

    const { unmount } = renderHook(() => useGuidedCombatSeed());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(useGuidedCreatorStore.getState().draft.techniqueIds).toEqual([]);

    unmount();
    renderHook(() => useGuidedCombatSeed());
    await waitFor(() => {
      expect(useGuidedCreatorStore.getState().draft.techniqueIds).toEqual([]);
      expect(useGuidedCreatorStore.getState().draft.guidedCombatSeedPathId).toBe('warrior-path');
    });
  });
});
