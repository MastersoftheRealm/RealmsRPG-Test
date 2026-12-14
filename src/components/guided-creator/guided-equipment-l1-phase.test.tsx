// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useGuidedCreatorStore } from '@/stores/guided-creator-store';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { GuidedEquipmentL1Phase } from './guided-equipment-l1-phase';

const tpBlockedCopy = GUIDED_CREATOR_COPY.steps.loadout.phases.weaponPhase.tpBlocked;

const weaponRow = {
  id: 'tp-heavy-weapon',
  name: 'TP Heavy Weapon',
  type: 'weapon',
  trainingPoints: 99,
};

const armorRow = {
  id: 'sample-armor',
  name: 'Sample Armor',
  type: 'armor',
  trainingPoints: 1,
};

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span data-testid="next-image">{props.alt ?? ''}</span>,
}));

vi.mock('@/hooks/use-guided-equipment-catalog', () => ({
  useGuidedEquipmentCatalog: () => ({
    catalog: new Map([
      [
        weaponRow.id,
        {
          id: weaponRow.id,
          name: weaponRow.name,
          type: weaponRow.type,
          trainingPoints: weaponRow.trainingPoints,
          properties: [],
        },
      ],
      [
        armorRow.id,
        {
          id: armorRow.id,
          name: armorRow.name,
          type: armorRow.type,
          trainingPoints: armorRow.trainingPoints,
          properties: [],
        },
      ],
    ]),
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
      if (phase === 'weapon') return [weaponRow];
      if (phase === 'armor') return [armorRow];
      return [];
    },
    pathRecommendedIdSet: () => new Set<string>(),
    filterPoolToPhase: () => [],
  };
});

vi.mock('@/lib/guided-creator/loadout-tp', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/guided-creator/loadout-tp')>();
  return {
    ...actual,
    wouldExceedLoadoutTp: vi.fn(() => true),
  };
});

const sharedProps = {
  draft: {
    ...useGuidedCreatorStore.getState().draft,
    archetypeType: 'martial' as const,
    mart_abil: 'strength' as const,
  },
  pool: [
    { id: weaponRow.id, quantity: 1 },
    { id: armorRow.id, quantity: 1 },
  ],
  officialItems: [],
  userItems: [],
  codexEquipment: [],
  currencyRemaining: 9999,
  onDraftChange: vi.fn(),
};

describe('GuidedEquipmentL1Phase training point warning', () => {
  it('shows the TP block message on the weapon phase only', async () => {
    const user = userEvent.setup();

    const { rerender } = render(<GuidedEquipmentL1Phase {...sharedProps} phase="weapon" />);

    await user.click(screen.getByLabelText(`Select ${weaponRow.name}`));

    expect(screen.getByRole('status').textContent).toBe(tpBlockedCopy);

    rerender(<GuidedEquipmentL1Phase {...sharedProps} phase="armor" />);

    expect(screen.getByLabelText(`Select ${armorRow.name}`)).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
