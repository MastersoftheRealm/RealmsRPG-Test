// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getGameRulesFallback } from '@/hooks';
import { codexKeys } from '@/hooks/use-codex';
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

vi.mock('@/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks')>();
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
    useOfficialLibrary: () => ({ data: [], isLoading: false }),
    useItemProperties: () => ({
      data: [{ id: 1, name: 'Sharp', base_tp: 7 }],
      isLoading: false,
    }),
    useEquipment: () => ({ data: [], isLoading: false }),
    usePowerParts: () => ({ data: [], isLoading: false }),
    useTechniqueParts: () => ({ data: [], isLoading: false }),
    usePathListFilter: () => ({
      selectedPathIds: [],
      setSelectedPathIds,
      pathIndex: { options: [] },
      pathRecommendedIds: null,
      pathFilterActive: false,
    }),
  };
});

function renderWithQuery(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  queryClient.setQueryData(codexKeys.collection('coreRules'), getGameRulesFallback());
  queryClient.setQueryData(codexKeys.collection('itemProperties'), [
    { id: 1, name: 'Sharp', base_tp: 7 },
  ]);
  queryClient.setQueryData(codexKeys.collection('equipment'), []);
  queryClient.setQueryData(codexKeys.collection('parts'), []);
  queryClient.setQueryData(codexKeys.collection('archetypes'), []);
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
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
    renderWithQuery(<PowersTechniquesStep />);
    const budgetBar = screen.getByRole('status', { name: 'Character resources' });
    expect(budgetBar.textContent).toMatch(/15\s*\/\s*22/);
  });
});
