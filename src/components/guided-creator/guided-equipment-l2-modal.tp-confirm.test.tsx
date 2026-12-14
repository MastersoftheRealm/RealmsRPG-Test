// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SelectableItem } from '@/components/patterns/select/unified-selection-modal';
import { useGuidedCreatorStore } from '@/stores/guided-creator-store';
import { PROPERTY_IDS } from '@/lib/id-constants';
import type { EligibleEquipmentRow } from '@/lib/guided-creator/equipment-eligibility';
import { buildGuidedEquipmentL2Items } from '@/lib/guided-creator/guided-equipment-l2';
import type { EquipmentEligibilityContext } from '@/lib/guided-creator/equipment-eligibility';
import { GuidedEquipmentL2Modal } from './guided-equipment-l2-modal';

const greataxeRow: EligibleEquipmentRow = {
  id: 'w2',
  name: 'Greataxe',
  type: 'weapon',
  rarity: 'common',
  trainingPoints: 6,
  gold_cost: 10,
  properties: [{ id: PROPERTY_IDS.TWO_HANDED, name: 'Two-Handed' }],
};

const expensiveGreataxeRow: EligibleEquipmentRow = {
  ...greataxeRow,
  id: 'w-expensive',
  gold_cost: 500,
};

const catalog = new Map<string, EligibleEquipmentRow>([
  ['w2', greataxeRow],
  ['w-expensive', expensiveGreataxeRow],
]);

const greataxeSelection: SelectableItem[] = [
  {
    id: 'w2',
    name: 'Greataxe',
    data: {
      ref: { id: 'w2', quantity: 1 },
      category: 'weapon',
      row: greataxeRow,
    },
  },
];

const expensiveSelection: SelectableItem[] = [
  {
    id: 'w-expensive',
    name: 'Greataxe',
    data: {
      ref: { id: 'w-expensive', quantity: 1 },
      category: 'weapon',
      row: expensiveGreataxeRow,
    },
  },
];

vi.mock('@/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks')>();
  return {
    ...actual,
    usePathListFilter: () => ({
      selectedPathIds: [],
      setSelectedPathIds: vi.fn(),
      pathIndex: { options: [] },
      pathRecommendedIds: null,
      pathFilterActive: false,
    }),
    useOfficialLibrary: () => ({ data: [], isLoading: false }),
    useUserPowers: () => ({ data: [], isLoading: false }),
    useUserTechniques: () => ({ data: [], isLoading: false }),
    useUserItems: () => ({ data: [], isLoading: false }),
    useEquipment: () => ({ data: [], isLoading: false }),
    useItemProperties: () => ({ data: [], isLoading: false }),
    usePowerParts: () => ({ data: [], isLoading: false }),
    useTechniqueParts: () => ({ data: [], isLoading: false }),
  };
});

vi.mock('@/components/patterns', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/components/patterns')>();
  return {
    ...mod,
    UnifiedSelectionModal: ({
      confirmDisabled,
      onConfirm,
      items = [],
    }: {
      confirmDisabled?: (selected: SelectableItem[]) => boolean;
      onConfirm?: (selected: SelectableItem[]) => void;
      items?: SelectableItem[];
    }) => {
      const tpOverDisabled = confirmDisabled?.(greataxeSelection) ?? false;
      const currencyDisabled = confirmDisabled?.(expensiveSelection) ?? false;
      return (
        <div>
          <ul>
            {items.map((item) => (
              <li key={item.id}>{item.name}</li>
            ))}
          </ul>
          <button
            type="button"
            disabled={tpOverDisabled}
            aria-label="confirm-tp-over"
            onClick={() => onConfirm?.(greataxeSelection)}
          >
            Confirm TP over
          </button>
          <button
            type="button"
            disabled={currencyDisabled}
            aria-label="confirm-currency-block"
            onClick={() => onConfirm?.(expensiveSelection)}
          >
            Confirm currency block
          </button>
        </div>
      );
    },
  };
});

const baseDraft = useGuidedCreatorStore.getState().draft;

const baseProps = {
  isOpen: true,
  phase: 'weapon' as const,
  draft: baseDraft,
  catalog,
  items: greataxeSelection,
  tpLimit: 4,
  currencyStarting: 200,
  onClose: vi.fn(),
  onDraftChange: vi.fn(),
};

const armamentBrowseCtx: EquipmentEligibilityContext = {
  phase: 'weapon',
  abilities: baseDraft.abilities,
  martAbil: 'strength',
  powAbil: null,
  archetypeType: 'martial',
  pathRecommendedIds: new Set(),
  selectedTpSpent: 0,
  tpLimit: 30,
  martialProficiency: 2,
  rules: { ARMAMENT_PROFICIENCY: { table: [{ martialProf: 2, armamentMax: 12 }] } },
};

const browseCatalog = new Map([
  [
    'w-cap',
    {
      id: 'w-cap',
      name: 'Proficiency overflow',
      type: 'weapon' as const,
      rarity: 'common' as const,
      trainingPoints: 20,
      gold_cost: 5,
      properties: [],
    },
  ],
  ['w2', greataxeRow],
]);

describe('GuidedEquipmentL2Modal browse blocks', () => {
  it('omits weapons above the armament proficiency cap from browse items', () => {
    const items = buildGuidedEquipmentL2Items('weapon', browseCatalog, armamentBrowseCtx, [], []);
    render(
      <GuidedEquipmentL2Modal {...baseProps} catalog={browseCatalog} items={items} tpLimit={30} />,
    );
    expect(screen.queryByText('Proficiency overflow')).toBeNull();
    expect(screen.getByText('Greataxe')).toBeTruthy();
  });
});

describe('GuidedEquipmentL2Modal Training Points confirm', () => {
  it('keeps Confirm enabled when weapon spend exceeds the Training Points pool', () => {
    render(<GuidedEquipmentL2Modal {...baseProps} />);
    expect(screen.getByRole('button', { name: 'confirm-tp-over' })).toHaveProperty(
      'disabled',
      false,
    );
  });

  it('keeps Confirm disabled when Currency exceeds the starting budget', () => {
    render(<GuidedEquipmentL2Modal {...baseProps} />);
    expect(screen.getByRole('button', { name: 'confirm-currency-block' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('applies weapon Confirm over the Training Points pool', async () => {
    const user = userEvent.setup();
    const onDraftChange = vi.fn();

    render(<GuidedEquipmentL2Modal {...baseProps} onDraftChange={onDraftChange} />);
    await user.click(screen.getByRole('button', { name: 'confirm-tp-over' }));

    expect(onDraftChange).toHaveBeenCalledWith(
      expect.objectContaining({
        loadoutWeapons: [{ id: 'w2', quantity: 1 }],
      }),
    );
  });
});
