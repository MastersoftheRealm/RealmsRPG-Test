// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

vi.mock('@/hooks/use-official-library', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/use-official-library')>();
  const itemRows = [{ id: 'path-w', name: 'Battleaxe', type: 'weapon', properties: [] }];
  return {
    ...actual,
    useOfficialLibrary: (kind: string) => ({
      data: kind === 'items' ? itemRows : [],
      isLoading: false,
    }),
  };
});

vi.mock('@/hooks/use-user-library', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/use-user-library')>();
  return {
    ...actual,
    useUserItems: () => ({
      data: [{ id: 'user-w', name: 'user-w', type: 'weapon', properties: [] }],
      isLoading: false,
    }),
    useUserPowers: () => ({ data: [], isLoading: false }),
    useUserTechniques: () => ({ data: [], isLoading: false }),
  };
});

vi.mock('@/hooks/use-game-rules', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/use-game-rules')>();
  return {
    ...actual,
    useGameRules: () => ({
      rules: actual.getGameRulesFallback(),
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
    useCodexEquipment: () => ({ data: [], isLoading: false }),
    useCodexItemProperties: () => ({ data: [], isLoading: false }),
    useCodexArchetypes: () => ({ data: [], isLoading: false }),
    useCodexPowerParts: () => ({ data: [], isLoading: false }),
    useCodexTechniqueParts: () => ({ data: [], isLoading: false }),
  };
});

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
    render(<LoadoutStep />);
    expect(screen.getByText('user-w')).toBeTruthy();
    expect(screen.getByText('Battleaxe')).toBeTruthy();
  });
});
