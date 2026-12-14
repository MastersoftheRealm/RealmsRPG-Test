// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { usePowersTechniquesSelection } from './use-powers-techniques-selection';

function makeDraft(overrides: Partial<GuidedDraft> = {}): GuidedDraft {
  return {
    powerIds: [],
    techniqueIds: [],
    innatePowerIds: [],
    ...overrides,
  } as GuidedDraft;
}

describe('usePowersTechniquesSelection toggleRegularId', () => {
  it('adds a power when Training Points are already at the pool limit', () => {
    const updateDraft = vi.fn();
    const draft = makeDraft();

    const { result } = renderHook(() =>
      usePowersTechniquesSelection({
        draft,
        updateDraft,
        isTechniques: false,
        showInnateTrack: false,
        isLoading: true,
        pathData: null,
        lookup: new Map(),
        allOptionIds: [],
        innateRecommendedIds: [],
        selectedIds: [],
        selectedInnateIds: [],
        loadoutTpSpent: 10,
        loadoutTpLimit: 10,
        regularTpSpent: 0,
        innateTpSpent: 0,
        innateEnergyMax: 0,
        innateThreshold: 0,
        resolveTpCost: () => 3,
        resolveEnergy: () => undefined,
      }),
    );

    act(() => {
      result.current.toggleRegularId('spark');
    });

    expect(updateDraft).toHaveBeenCalledWith({ powerIds: ['spark'], innatePowerIds: [] });
  });
});
