// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useGuidedCreatorStore } from '@/stores/guided-creator-store';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { PROPERTY_IDS } from '@/lib/id-constants';
import { GuidedEquipmentL1Phase } from './guided-equipment-l1-phase';

const phaseCopy = GUIDED_CREATOR_COPY.steps.loadout.phases;

const heavyTpWeapon = {
  id: 'tp-heavy-weapon',
  name: 'TP Heavy Weapon',
  type: 'weapon',
  trainingPoints: 99,
  gold_cost: 1,
  properties: [],
};

const expensiveWeapon = {
  id: 'expensive-weapon',
  name: 'Expensive Weapon',
  type: 'weapon',
  trainingPoints: 2,
  gold_cost: 500,
  properties: [],
};

const greataxe = {
  id: 'greataxe',
  name: 'Greataxe',
  type: 'weapon',
  trainingPoints: 6,
  gold_cost: 10,
  properties: [{ id: PROPERTY_IDS.TWO_HANDED, name: 'Two-Handed' }],
};

const shield = {
  id: 'shield',
  name: 'Shield',
  type: 'shield',
  trainingPoints: 2,
  gold_cost: 5,
  properties: [],
};

const armorRow = {
  id: 'sample-armor',
  name: 'Sample Armor',
  type: 'armor',
  trainingPoints: 1,
  gold_cost: 1,
};

function catalogMap(...rows: Array<Record<string, unknown>>) {
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        name: row.name,
        type: row.type,
        trainingPoints: row.trainingPoints,
        gold_cost: row.gold_cost,
        properties: row.properties ?? [],
      },
    ]),
  );
}

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span data-testid="next-image">{props.alt ?? ''}</span>,
}));

vi.mock('@/hooks/use-guided-equipment-catalog', () => ({
  useGuidedEquipmentCatalog: () => ({
    catalog: catalogMap(heavyTpWeapon, expensiveWeapon, greataxe, shield, armorRow),
    itemProperties: [],
    rules: {},
    allOfficial: [],
  }),
}));

vi.mock('@/lib/guided-creator/equipment-phase-candidates', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/guided-creator/equipment-phase-candidates')>();
  return {
    ...actual,
    getPhaseL1Candidates: (_pool: unknown, phase: 'weapon' | 'armor' | 'gear') => {
      if (phase === 'weapon') {
        return [heavyTpWeapon, expensiveWeapon, greataxe, shield];
      }
      if (phase === 'armor') return [armorRow];
      return [];
    },
    pathRecommendedIdSet: () => new Set<string>(),
    filterPoolToPhase: () => [],
  };
});

const sharedProps = {
  draft: {
    ...useGuidedCreatorStore.getState().draft,
    archetypeType: 'martial' as const,
    mart_abil: 'strength' as const,
  },
  pool: [{ id: heavyTpWeapon.id, quantity: 1 }],
  officialItems: [],
  userItems: [],
  codexEquipment: [],
  currencyRemaining: 9999,
  onDraftChange: vi.fn(),
};

describe('GuidedEquipmentL1Phase loadout picks', () => {
  it('allows a weapon that exceeds the Training Points pool', async () => {
    const user = userEvent.setup();
    const onDraftChange = vi.fn();

    render(
      <GuidedEquipmentL1Phase {...sharedProps} onDraftChange={onDraftChange} phase="weapon" />,
    );

    await user.click(screen.getByLabelText(`Select ${heavyTpWeapon.name}`));

    expect(onDraftChange).toHaveBeenCalled();
    expect(screen.queryByText(phaseCopy.weaponPhase.currencyBlocked)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('blocks Currency over budget on weapon select', async () => {
    const user = userEvent.setup();
    const onDraftChange = vi.fn();

    render(
      <GuidedEquipmentL1Phase
        {...sharedProps}
        currencyRemaining={5}
        onDraftChange={onDraftChange}
        phase="weapon"
      />,
    );

    await user.click(screen.getByLabelText(`Select ${expensiveWeapon.name}`));

    expect(onDraftChange).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe(phaseCopy.weaponPhase.currencyBlocked);
  });

  it('blocks two-handed weapon with shield', async () => {
    const user = userEvent.setup();
    const onDraftChange = vi.fn();

    render(
      <GuidedEquipmentL1Phase
        {...sharedProps}
        draft={{
          ...sharedProps.draft,
          loadoutWeapons: [{ id: shield.id, quantity: 1 }],
          armaments: [{ id: shield.id, quantity: 1 }],
        }}
        onDraftChange={onDraftChange}
        phase="weapon"
      />,
    );

    await user.click(screen.getByLabelText(`Select ${greataxe.name}`));

    expect(onDraftChange).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe(
      'Two-handed weapons cannot be used with a shield.',
    );
  });
});
