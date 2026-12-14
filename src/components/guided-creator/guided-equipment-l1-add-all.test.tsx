// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CodexEquipmentItem } from '@/types/codex';
import type { LibraryItem } from '@/types/library';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { useGuidedCreatorStore } from '@/stores/guided-creator-store';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { GuidedEquipmentL1Phase } from './guided-equipment-l1-phase';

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

const warriorGearPool = [
  { id: '5', quantity: 2 },
  { id: '2', quantity: 1 },
  { id: '3', quantity: 2 },
  { id: '8', quantity: 1 },
] as const;

const codexEquipment: CodexEquipmentItem[] = [
  codexItem({ id: '5', name: 'Health Potion', currency: 25 }),
  codexItem({ id: '2', name: 'Bag', currency: 6 }),
  codexItem({ id: '3', name: 'Bandage', currency: 4 }),
  codexItem({ id: '8', name: 'Flint & Steel Fire Starter', currency: 4 }),
];

function gearPhaseDraft(): GuidedDraft {
  const base = useGuidedCreatorStore.getState().draft;
  return {
    ...base,
    archetypeType: 'martial' as const,
    mart_abil: 'strength' as const,
    pow_abil: null,
    abilities: {
      strength: 0,
      vitality: 0,
      agility: 0,
      acuity: 0,
      intelligence: 0,
      charisma: 0,
    },
    loadoutWeapons: [],
    loadoutArmor: [],
    armaments: [],
    equipment: [],
  };
}

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span data-testid="next-image">{props.alt ?? ''}</span>,
}));

vi.mock('@/hooks/use-guided-equipment-catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/use-guided-equipment-catalog')>();
  const { buildEquipmentCatalogRows } = await import('@/lib/guided-creator/equipment-catalog-rows');
  const { computeGuidedLoadoutTpSummary } = await import('@/lib/guided-creator/loadout-tp');
  return {
    ...actual,
    useGuidedEquipmentCatalog: (
      draft: GuidedDraft,
      officialItems: LibraryItem[],
      codexEquipment: CodexEquipmentItem[],
      options?: { userItems?: LibraryItem[] | undefined },
    ) => {
      const userItems = options?.userItems ?? [];
      const itemProperties: never[] = [];
      const rules = {};
      const allOfficial = [...officialItems, ...userItems];
      const catalog = buildEquipmentCatalogRows(officialItems, codexEquipment, itemProperties);
      const tpSummary = computeGuidedLoadoutTpSummary(
        draft,
        allOfficial,
        codexEquipment,
        itemProperties,
        rules,
      );
      return {
        catalog,
        tpSummary,
        itemProperties,
        rules,
        scopedOfficial: officialItems,
        allOfficial,
      };
    },
  };
});

function renderGearPhase(options: {
  currencyRemaining: number;
  draft?: GuidedDraft;
  onDraftChange?: (partial: Partial<GuidedDraft>) => void;
}) {
  const onDraftChange = options.onDraftChange ?? vi.fn<(partial: Partial<GuidedDraft>) => void>();
  const draft = options.draft ?? gearPhaseDraft();

  render(
    <GuidedEquipmentL1Phase
      phase="gear"
      draft={draft}
      pool={[...warriorGearPool]}
      officialItems={[] as LibraryItem[]}
      userItems={[]}
      codexEquipment={codexEquipment}
      currencyRemaining={options.currencyRemaining}
      onDraftChange={onDraftChange}
    />,
  );

  return { onDraftChange, draft };
}

function selectCard(name: string) {
  return screen.getAllByLabelText(`Select ${name}`)[0]!;
}

describe('GuidedEquipmentL1Phase add all recommended gear', () => {
  afterEach(() => {
    cleanup();
  });

  it('adds affordable recommended gear and shows currency blocked when some are skipped', async () => {
    const user = userEvent.setup();
    const { onDraftChange } = renderGearPhase({ currencyRemaining: 51 });

    await user.click(screen.getByRole('button', { name: phaseCopy.gearPhase.addAllRecommended }));

    expect(onDraftChange).toHaveBeenCalled();
    const lastCall = vi.mocked(onDraftChange).mock.calls.at(-1)?.[0] as Partial<GuidedDraft>;
    // 51 covers the cheap lines (4 + 6 + 8) and not the 50-cost pair once those are taken.
    expect(lastCall.equipment).toEqual([
      { id: '2', quantity: 1 },
      { id: '3', quantity: 2 },
      { id: '8', quantity: 1 },
    ]);
    expect(screen.getByRole('status').textContent).toBe(phaseCopy.gearPhase.currencyBlocked);
  });

  it('adds a single affordable recommended item when selected alone', async () => {
    const user = userEvent.setup();
    const { onDraftChange } = renderGearPhase({ currencyRemaining: 51 });

    await user.click(selectCard('Bag'));

    expect(onDraftChange).toHaveBeenCalled();
    const lastCall = vi.mocked(onDraftChange).mock.calls.at(-1)?.[0] as Partial<GuidedDraft>;
    expect(lastCall.equipment).toEqual([{ id: '2', quantity: 1 }]);
    expect(screen.queryByText(phaseCopy.gearPhase.currencyBlocked)).toBeNull();
  });
});
