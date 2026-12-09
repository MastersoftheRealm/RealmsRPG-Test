// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getGameRulesFallback } from '@/hooks/use-game-rules';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { PowersTechniquesStep } from './powers-techniques-step';

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span data-testid="next-image">{props.alt ?? ''}</span>,
}));

vi.mock('../use-guided-path-data', () => ({
  useGuidedPathData: () => ({
    pathData: undefined,
    archetype: undefined,
    isLoading: false,
  }),
}));

vi.mock('@/lib/guided-creator/use-guided-deep-entry-on-arrival', () => ({
  useGuidedDeepEntryOnArrival: () => {},
}));

const setSelectedPathIds = vi.fn();

vi.mock('@/hooks/use-user-library', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/use-user-library')>();
  return {
    ...actual,
    useUserItems: () => ({
      data: [
        {
          id: 'user-w',
          name: 'user-w',
          type: 'weapon',
          properties: [{ name: 'Sharp', op_1_lvl: 0 }],
        },
      ],
      isLoading: false,
    }),
    useUserPowers: () => ({ data: [], isLoading: false }),
    useUserTechniques: () => ({ data: [], isLoading: false }),
  };
});

vi.mock('@/hooks/use-official-library', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/use-official-library')>();
  return {
    ...actual,
    useOfficialLibrary: () => ({ data: [], isLoading: false }),
  };
});

vi.mock('@/hooks/use-game-rules', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/use-game-rules')>();
  return {
    ...actual,
    useGameRules: () => ({
      rules: getGameRulesFallback(),
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    }),
  };
});

vi.mock('@/hooks/use-codex', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/use-codex')>();
  return {
    ...actual,
    useCodexItemProperties: () => ({
      data: [{ id: 1, name: 'Sharp', base_tp: 7 }],
      isLoading: false,
    }),
    useCodexEquipment: () => ({ data: [], isLoading: false }),
    useCodexPowerParts: () => ({ data: [], isLoading: false }),
    useCodexTechniqueParts: () => ({ data: [], isLoading: false }),
    useCodexArchetypes: () => ({ data: [], isLoading: false }),
  };
});

vi.mock('@/hooks/use-path-recommendation-index', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/hooks/use-path-recommendation-index')>();
  return {
    ...actual,
    usePathListFilter: () => ({
      selectedPathIds: [],
      setSelectedPathIds,
      pathIndex: { options: [] },
      pathRecommendedIds: null,
      pathFilterActive: false,
    }),
  };
});

function trainingPointsPill(): HTMLElement {
  const label = screen.getByText('Training Points');
  const pill = label.closest('span.inline-flex.items-center.gap-2.px-3');
  if (!pill) {
    throw new Error('Training Points PointStatus pill not found');
  }
  return pill as HTMLElement;
}

function patchDraft(overrides: Partial<GuidedDraft>) {
  return {
    creatorEntryMode: 'guided' as const,
    archetypeType: null,
    powersPhase: 'powers' as const,
    armaments: [{ id: 'user-w', quantity: 1 }],
    loadoutWeapons: [{ id: 'user-w', quantity: 1 }],
    powerIds: [],
    innatePowerIds: [],
    techniqueIds: [],
    ...overrides,
  };
}

describe('PowersTechniquesStep loadout Training Points', () => {
  beforeEach(async () => {
    setSelectedPathIds.mockClear();
    localStorage.clear();
    const mod = await vi.importActual<typeof import('@/stores/guided-creator-store')>(
      '@/stores/guided-creator-store',
    );
    const base = mod.useGuidedCreatorStore.getState().draft;
    mod.useGuidedCreatorStore.setState({
      navigationIntent: 'back',
      draft: { ...base, ...patchDraft({}) },
    });
  });

  it('counts My Library loadout property TP in the Training Points status pill', () => {
    render(<PowersTechniquesStep />);
    expect(trainingPointsPill().textContent).toMatch(/15\s*\/\s*22/);
  });
});