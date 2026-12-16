// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SummaryChipList } from '@/components/patterns';
import {
  buildEquipmentLookup,
  resolveRevealLoadoutItems,
} from '@/lib/guided-creator/resolve-loadout-items';

describe('guided reveal loadout chips', () => {
  it('renders Bag from draft.equipment via SummaryChipList', () => {
    const lookup = buildEquipmentLookup(
      [
        {
          id: 'gs',
          docId: 'gs',
          name: 'Greatsword',
          type: 'weapon',
          properties: [],
        },
      ],
      [
        {
          id: 'bag',
          name: 'Bag',
          type: 'equipment',
          description: '',
          currency: 6,
          gold_cost: 6,
          properties: [],
        },
      ],
    );
    const chips = resolveRevealLoadoutItems(
      {
        loadoutWeapons: [{ id: 'gs', quantity: 1 }],
        loadoutArmor: [],
        armaments: [{ id: 'gs', quantity: 1 }],
        equipment: [{ id: 'bag', quantity: 1 }],
      },
      lookup,
    ).map((item) => {
      const qty = item.quantity > 1 ? ` ×${item.quantity}` : '';
      return {
        key: `${item.category}-${item.id}`,
        label: `${item.name}${qty}`,
        description: item.description,
        variant: 'list' as const,
      };
    });

    render(<SummaryChipList items={chips} />);
    expect(screen.getByText('Greatsword')).toBeTruthy();
    expect(screen.getByText('Bag')).toBeTruthy();
  });
});
