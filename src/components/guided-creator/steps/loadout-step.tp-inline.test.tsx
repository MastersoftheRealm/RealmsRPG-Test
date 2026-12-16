// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { PROPERTY_IDS } from '@/lib/id-constants';
import { LoadoutStep } from './loadout-step';

const greataxeRow = {
  id: 'inline-w2',
  name: 'Inline Greataxe',
  type: 'weapon' as const,
  rarity: 'common' as const,
  trainingPoints: 6,
  gold_cost: 10,
  properties: [{ id: PROPERTY_IDS.TWO_HANDED, name: 'Two-Handed' }],
};

const shieldRow = {
  id: 'inline-shield',
  name: 'Inline Shield',
  type: 'shield' as const,
  rarity: 'common' as const,
  trainingPoints: 2,
  gold_cost: 5,
  properties: [],
};

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span data-testid="next-image">{props.alt ?? ''}</span>,
}));

vi.mock('../use-guided-path-data', () => ({
  useGuidedPathData: () => ({
    pathData: null,
    archetype: null,
    isLoading: false,
  }),
}));

vi.mock('@/lib/guided-creator/use-guided-deep-entry-on-arrival', () => ({
  useGuidedDeepEntryOnArrival: () => {},
}));

vi.mock('@/hooks/use-user-library', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/use-user-library')>();
  return {
    ...actual,
    useUserItems: () => ({ data: [], isLoading: false }),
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

const inlineCatalog = new Map<string, typeof greataxeRow | typeof shieldRow>([
  [greataxeRow.id, greataxeRow],
  [shieldRow.id, shieldRow],
]);

vi.mock('@/hooks/use-guided-equipment-catalog', () => ({
  useGuidedEquipmentCatalog: () => ({
    catalog: inlineCatalog,
    itemProperties: [],
    tpSummary: { spent: 0, limit: 4, remaining: 4 },
    allOfficial: [],
  }),
}));

vi.mock('@/hooks/use-guided-equipment-l2-catalog', () => ({
  useGuidedEquipmentL2Catalog: () => ({
    catalog: inlineCatalog,
    tpSummary: { spent: 0, limit: 4, remaining: 4 },
    items: [
      {
        id: greataxeRow.id,
        name: greataxeRow.name,
        data: {
          ref: { id: greataxeRow.id, quantity: 1 },
          category: 'weapon',
          row: greataxeRow,
        },
      },
      {
        id: shieldRow.id,
        name: shieldRow.name,
        data: {
          ref: { id: shieldRow.id, quantity: 1 },
          category: 'weapon',
          row: shieldRow,
        },
      },
    ],
  }),
}));

function patchDraft(overrides: Partial<GuidedDraft>) {
  return {
    creatorEntryMode: 'custom' as const,
    archetypePathId: null,
    equipmentPhase: 'weapon' as const,
    archetypeType: 'martial' as const,
    mart_abil: 'strength' as const,
    loadoutWeapons: [],
    armaments: [],
    ...overrides,
  };
}

describe('LoadoutStep inline catalog Training Points', () => {
  beforeEach(async () => {
    const mod = await vi.importActual<typeof import('@/stores/guided-creator-store')>(
      '@/stores/guided-creator-store',
    );
    const base = mod.useGuidedCreatorStore.getState().draft;
    mod.useGuidedCreatorStore.setState({
      navigationIntent: 'back',
      draft: { ...base, ...patchDraft({}) },
    });
  });

  it('toggles a weapon over the Training Points pool on the inline catalog', async () => {
    const user = userEvent.setup();
    render(<LoadoutStep />);

    await user.click(screen.getByLabelText(`Select ${greataxeRow.name}`));

    const draft = (
      await vi.importActual<typeof import('@/stores/guided-creator-store')>(
        '@/stores/guided-creator-store',
      )
    ).useGuidedCreatorStore.getState().draft;
    expect(draft.loadoutWeapons).toEqual([{ id: greataxeRow.id, quantity: 1 }]);
  });

  it('shows the two-handed + shield block on inline toggle', async () => {
    const user = userEvent.setup();
    const mod = await vi.importActual<typeof import('@/stores/guided-creator-store')>(
      '@/stores/guided-creator-store',
    );
    const base = mod.useGuidedCreatorStore.getState().draft;
    mod.useGuidedCreatorStore.setState({
      draft: {
        ...base,
        ...patchDraft({
          loadoutWeapons: [{ id: shieldRow.id, quantity: 1 }],
          armaments: [{ id: shieldRow.id, quantity: 1 }],
        }),
      },
    });

    render(<LoadoutStep />);
    await user.click(screen.getByLabelText(`Select ${greataxeRow.name}`));

    expect(screen.getByRole('alert').textContent).toContain(
      'Two-handed weapons cannot be used with a shield.',
    );
  });
});
