// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ItemPropertyTpRow } from '@/lib/calculators/item-calc';
import {
  computeGuidedLoadoutTpSummary,
  resolveItemTrainingPoints,
} from '@/lib/guided-creator/loadout-tp';
import { useGuidedCreatorStore } from '@/stores/guided-creator-store';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { PROPERTY_IDS } from '@/lib/id-constants';
import type { LibraryItem } from '@/types/library';
import type { CodexEquipmentItem } from '@/types/codex';
import type { GuidedDraft } from '@/stores/guided-creator-store';
import { GuidedEquipmentL1Phase } from './guided-equipment-l1-phase';

const phaseCopy = GUIDED_CREATOR_COPY.steps.loadout.phases;

const heavyTpPropertyId = 88_001;

const itemPropertyRows: ItemPropertyTpRow[] = [
  {
    id: String(heavyTpPropertyId),
    name: 'Heavy training load',
    description: '',
    base_tp: 99,
    base_ip: 0,
    base_c: 0,
    mechanic: true,
  },
];

const expensivePropertyId = 88_002;

const expensivePropertyRows: ItemPropertyTpRow[] = [
  ...itemPropertyRows,
  {
    id: String(expensivePropertyId),
    name: 'Expensive maker',
    description: '',
    base_tp: 1,
    base_ip: 0,
    base_c: 500,
    mechanic: true,
  },
];

const twoHandedPropertyRows: ItemPropertyTpRow[] = [
  ...itemPropertyRows,
  {
    id: String(PROPERTY_IDS.TWO_HANDED),
    name: 'Two-Handed',
    description: '',
    base_tp: 1,
    base_ip: 0,
    base_c: 0,
    mechanic: true,
  },
];

function officialWeapon(
  id: string,
  name: string,
  propertyId: number,
  propertyName: string,
): LibraryItem {
  return {
    id,
    docId: `doc-${id}`,
    name,
    type: 'weapon',
    properties: [{ id: propertyId, name: propertyName, op_1_lvl: 0 }],
  };
}

function officialArmor(id: string, name: string): LibraryItem {
  return {
    id,
    docId: `doc-${id}`,
    name,
    type: 'armor',
    properties: [{ id: heavyTpPropertyId, name: 'Heavy training load', op_1_lvl: 0 }],
  };
}

const heavyTpWeapon = officialWeapon(
  'tp-heavy-weapon',
  'TP Heavy Weapon',
  heavyTpPropertyId,
  'Heavy training load',
);

const heavyTpArmor = officialArmor('tp-heavy-armor', 'TP Heavy Armor');

const expensiveWeapon = officialWeapon(
  'expensive-weapon',
  'Expensive Weapon',
  expensivePropertyId,
  'Expensive maker',
);

const greataxeOfficial = officialWeapon(
  'greataxe',
  'Greataxe',
  PROPERTY_IDS.TWO_HANDED,
  'Two-Handed',
);

const shieldOfficial: LibraryItem = {
  id: 'shield',
  docId: 'doc-shield',
  name: 'Shield',
  type: 'shield',
  properties: [],
};

const rules = {};

const hookState = vi.hoisted(() => ({
  itemProperties: [] as ItemPropertyTpRow[],
}));

function tpPoolFixtureDraft(): GuidedDraft {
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

/** Same predicate master's `wouldExceedLoadoutTp` used (without the already-selected early exit). */
function assertPickExceedsLoadoutTpPool(
  draft: GuidedDraft,
  ref: { id: string; quantity?: number | undefined },
  officialItems: LibraryItem[],
  propertyRows: ItemPropertyTpRow[],
) {
  const summary = computeGuidedLoadoutTpSummary(draft, officialItems, [], propertyRows, rules);
  const addTp =
    (resolveItemTrainingPoints(ref.id, officialItems, [], propertyRows) ?? 0) *
    Math.max(1, ref.quantity ?? 1);
  expect(addTp).toBeGreaterThan(0);
  expect(summary.limit).toBeGreaterThan(0);
  expect(summary.spent + addTp).toBeGreaterThan(summary.limit);
}

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span data-testid="next-image">{props.alt ?? ''}</span>,
}));

vi.mock('@/hooks/use-guided-equipment-catalog', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/hooks/use-guided-equipment-catalog')>();
  const { buildEquipmentCatalogRows } =
    await import('@/lib/guided-creator/equipment-catalog-rows');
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
      const itemProperties = hookState.itemProperties;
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

vi.mock('@/lib/guided-creator/equipment-phase-candidates', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/guided-creator/equipment-phase-candidates')>();
  return {
    ...actual,
    getPhaseL1Candidates: (
      _pool: unknown,
      phase: 'weapon' | 'armor' | 'gear',
      catalog: Map<string, { id: string; type: string; name: string }>,
    ) => {
      const rows = [...catalog.values()];
      if (phase === 'weapon') {
        return rows.filter((row) => row.type === 'weapon' || row.type === 'shield');
      }
      if (phase === 'armor') return rows.filter((row) => row.type === 'armor');
      return [];
    },
    pathRecommendedIdSet: () => new Set<string>(),
    filterPoolToPhase: () => [],
  };
});

function renderPhase(
  phase: 'weapon' | 'armor',
  options: {
    officialItems: LibraryItem[];
    onDraftChange?: (partial: Partial<GuidedDraft>) => void;
    currencyRemaining?: number;
    draft?: GuidedDraft;
  },
) {
  const onDraftChange = options.onDraftChange ?? vi.fn<(partial: Partial<GuidedDraft>) => void>();
  const draft = options.draft ?? tpPoolFixtureDraft();

  render(
    <GuidedEquipmentL1Phase
      phase={phase}
      draft={draft}
      pool={[{ id: options.officialItems[0]!.id, quantity: 1 }]}
      officialItems={options.officialItems}
      userItems={[]}
      codexEquipment={[]}
      currencyRemaining={options.currencyRemaining ?? 9999}
      onDraftChange={onDraftChange}
    />,
  );

  return { onDraftChange, draft };
}

function selectCard(name: string) {
  return screen.getAllByLabelText(`Select ${name}`)[0]!;
}

describe('GuidedEquipmentL1Phase loadout picks', () => {
  afterEach(() => {
    cleanup();
  });

  it('allows a weapon that exceeds the Training Points pool', async () => {
    hookState.itemProperties = itemPropertyRows;
    const user = userEvent.setup();
    const ref = { id: heavyTpWeapon.id, quantity: 1 };
    const officialItems = [heavyTpWeapon, expensiveWeapon];
    const draft = tpPoolFixtureDraft();
    assertPickExceedsLoadoutTpPool(draft, ref, officialItems, itemPropertyRows);

    const { onDraftChange } = renderPhase('weapon', { officialItems, draft });

    await user.click(selectCard(heavyTpWeapon.name));

    expect(onDraftChange).toHaveBeenCalled();
    expect(screen.queryByText(phaseCopy.weaponPhase.currencyBlocked)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('allows armor that exceeds the Training Points pool', async () => {
    hookState.itemProperties = itemPropertyRows;
    const user = userEvent.setup();
    const ref = { id: heavyTpArmor.id, quantity: 1 };
    const officialItems = [heavyTpArmor];
    const draft = tpPoolFixtureDraft();
    assertPickExceedsLoadoutTpPool(draft, ref, officialItems, itemPropertyRows);

    const { onDraftChange } = renderPhase('armor', { officialItems, draft });

    await user.click(selectCard(heavyTpArmor.name));

    expect(onDraftChange).toHaveBeenCalled();
    expect(screen.queryByText(phaseCopy.armorPhase.currencyBlocked)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('blocks Currency over budget on weapon select', async () => {
    hookState.itemProperties = expensivePropertyRows;
    const user = userEvent.setup();

    const { onDraftChange } = renderPhase('weapon', {
      officialItems: [heavyTpWeapon, expensiveWeapon],
      currencyRemaining: 5,
    });

    await user.click(selectCard(expensiveWeapon.name));

    expect(onDraftChange).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe(phaseCopy.weaponPhase.currencyBlocked);
  });

  it('blocks two-handed weapon with shield', async () => {
    hookState.itemProperties = twoHandedPropertyRows;
    const user = userEvent.setup();
    const draft = {
      ...tpPoolFixtureDraft(),
      loadoutWeapons: [{ id: shieldOfficial.id, quantity: 1 }],
      armaments: [{ id: shieldOfficial.id, quantity: 1 }],
    };

    const { onDraftChange } = renderPhase('weapon', {
      officialItems: [greataxeOfficial, shieldOfficial],
      draft,
    });

    await user.click(selectCard(greataxeOfficial.name));

    expect(onDraftChange).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe(
      'Two-handed weapons cannot be used with a shield.',
    );
  });
});