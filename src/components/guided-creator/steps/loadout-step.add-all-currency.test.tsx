// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CodexEquipmentItem } from '@/types/codex';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { LoadoutStep } from './loadout-step';

const phaseCopy = GUIDED_CREATOR_COPY.steps.loadout.phases;

function codexItem(
  partial: Partial<CodexEquipmentItem> & Pick<CodexEquipmentItem, 'id' | 'name' | 'currency'>,
): CodexEquipmentItem {
  return {
    type: 'equipment',
    description: '',
    gold_cost: 0,
    properties: [],
    ...partial,
  };
}

/** Warrior level-1 gear: Health Potion, Bag, Bandage, Flint & Steel. */
const warriorGear = [
  codexItem({ id: '5', name: 'Health Potion', currency: 25 }),
  codexItem({ id: '2', name: 'Bag', currency: 6 }),
  codexItem({ id: '3', name: 'Bandage', currency: 4 }),
  codexItem({ id: '8', name: 'Flint & Steel Fire Starter', currency: 4 }),
];

/**
 * Already-bought weapon. Tests set `currency` so Equipment's remainder is the
 * case under test (starting Currency is 200).
 */
const armsSpend = codexItem({
  id: 'arms-spend',
  name: 'Arms Spend',
  type: 'weapon',
  currency: 172,
});

const codexEquipment = [...warriorGear, armsSpend];

const cheapGear = [
  { id: '2', quantity: 1 },
  { id: '3', quantity: 2 },
  { id: '8', quantity: 1 },
];

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span data-testid="next-image">{props.alt ?? ''}</span>,
}));

vi.mock('@/lib/guided-creator/use-guided-deep-entry-on-arrival', () => ({
  useGuidedDeepEntryOnArrival: () => {},
}));

vi.mock('../use-guided-path-data', () => ({
  useGuidedPathData: () => ({
    pathData: {
      level1: {
        armamentRecommendations: [{ id: 'arms-spend', quantity: 1 }],
        equipmentRecommendations: [
          { id: '5', quantity: 2 },
          { id: '2', quantity: 1 },
          { id: '3', quantity: 2 },
          { id: '8', quantity: 1 },
        ],
      },
    },
    archetype: { type: 'martial' as const, name: 'Warrior' },
    isLoading: false,
  }),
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
    useOfficialLibrary: (kind: string) => ({
      data: kind === 'items' ? [] : [],
      isLoading: false,
    }),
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
    useCodexEquipment: () => ({ data: codexEquipment, isLoading: false }),
    useCodexItemProperties: () => ({ data: [], isLoading: false }),
    useCodexArchetypes: () => ({ data: [], isLoading: false }),
    useCodexPowerParts: () => ({ data: [], isLoading: false }),
    useCodexTechniqueParts: () => ({ data: [], isLoading: false }),
  };
});

describe('LoadoutStep add all recommended gear', () => {
  beforeEach(async () => {
    localStorage.clear();
    armsSpend.currency = 172;
    const mod = await vi.importActual<typeof import('@/stores/guided-creator-store')>(
      '@/stores/guided-creator-store',
    );
    const base = mod.useGuidedCreatorStore.getState().draft;
    mod.useGuidedCreatorStore.setState({
      navigationIntent: 'forward',
      entryNonce: 3,
      currentSubStep: 'loadout',
      draft: {
        ...base,
        creatorEntryMode: 'guided',
        archetypePathId: '8',
        archetypeType: 'martial',
        mart_abil: 'strength',
        pow_abil: null,
        equipmentPhase: 'gear',
        loadoutWeapons: [{ id: 'arms-spend', quantity: 1 }],
        loadoutArmor: [],
        armaments: [{ id: 'arms-spend', quantity: 1 }],
        equipment: [],
        currency: 200,
      } as GuidedDraft,
    });
  });

  afterEach(() => {
    cleanup();
  });

  async function clickAddAllRecommended() {
    const user = userEvent.setup();
    render(<LoadoutStep />);
    const continueToGear = screen.queryByRole('button', { name: phaseCopy.continueToGear });
    if (continueToGear) await user.click(continueToGear);
    await user.click(screen.getByRole('button', { name: phaseCopy.gearPhase.addAllRecommended }));
    const mod = await vi.importActual<typeof import('@/stores/guided-creator-store')>(
      '@/stores/guided-creator-store',
    );
    return mod.useGuidedCreatorStore.getState().draft.equipment;
  }

  it('shows the currency warning on the first Add all click at 28 Currency', async () => {
    armsSpend.currency = 172;
    const equipment = await clickAddAllRecommended();

    expect(equipment).toEqual(cheapGear);
    expect(screen.getByText(phaseCopy.gearPhase.currencyBlocked).textContent).toBe(
      phaseCopy.gearPhase.currencyBlocked,
    );
  });

  it('buys the cheap recommended lines before a 50-cost pair at 51 Currency', async () => {
    armsSpend.currency = 149;
    const equipment = await clickAddAllRecommended();

    expect(equipment).toEqual(cheapGear);
    expect(equipment.some((row) => row.id === '5')).toBe(false);
    expect(screen.getByText(phaseCopy.gearPhase.currencyBlocked).textContent).toBe(
      phaseCopy.gearPhase.currencyBlocked,
    );
  });
});
