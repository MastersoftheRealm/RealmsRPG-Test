// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getGameRulesFallback } from '@/hooks';
import { codexKeys } from '@/hooks/use-codex';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { LoadoutStep } from './loadout-step';

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span data-testid="next-image">{props.alt ?? ''}</span>,
}));

vi.mock('../use-guided-path-data', () => ({
  useGuidedPathData: () => ({
    pathData: {
      level1: {
        armamentRecommendations: [{ id: 'path-w', quantity: 1 }],
      },
    },
    archetype: { type: 'powered-martial' as const, name: 'Test path' },
    isLoading: false,
  }),
}));

vi.mock('@/lib/guided-creator/use-guided-deep-entry-on-arrival', () => ({
  useGuidedDeepEntryOnArrival: () => {},
}));

vi.mock('@/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks')>();
  return {
    ...actual,
    useUserItems: () => ({
      data: [{ id: 'user-w', name: 'user-w', type: 'weapon', properties: [] }],
      isLoading: false,
    }),
    useOfficialLibrary: () => ({
      data: [{ id: 'path-w', name: 'Battleaxe', type: 'weapon', properties: [] }],
      isLoading: false,
    }),
  };
});

function renderWithQuery(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  queryClient.setQueryData(codexKeys.collection('coreRules'), getGameRulesFallback());
  queryClient.setQueryData(codexKeys.collection('itemProperties'), []);
  queryClient.setQueryData(codexKeys.collection('equipment'), []);
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

function patchDraft(overrides: Partial<GuidedDraft>) {
  return {
    creatorEntryMode: 'guided' as const,
    archetypePathId: 'path-1',
    equipmentPhase: 'weapon' as const,
    loadoutWeapons: [{ id: 'user-w', quantity: 1 }],
    armaments: [{ id: 'user-w', quantity: 1 }],
    ...overrides,
  };
}

describe('LoadoutStep path L1 catalog', () => {
  beforeEach(async () => {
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

  it('shows My Library selected weapon on path recommendation cards alongside path gear', () => {
    renderWithQuery(<LoadoutStep />);
    expect(screen.getByText('user-w')).toBeTruthy();
    expect(screen.getByText('Battleaxe')).toBeTruthy();
  });
});
