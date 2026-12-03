// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ItemProperty } from '@/hooks';
import { PropertyCard } from './item-creator-helpers';
import type { ItemSelectedProperty } from './item-creator-bootstrap';

vi.mock('@/components/patterns', () => ({
  ValueStepper: ({ label }: { label: string }) => <span data-testid="value-stepper">{label}</span>,
}));

describe('item creator PropertyCard training points header', () => {
  it('shows published TP from trainingPointsForItemPropertyRef (not per-level IP math)', () => {
    const property = {
      id: 'narrow-step',
      name: 'Narrow Step',
      description: 'Fractional option uses whole-level bump.',
      type: 'weapon',
      base_ip: 0,
      base_tp: 0.5,
      base_c: 0,
      op_1_ip: 0,
      op_1_tp: 0.1,
      op_1_c: 0,
      op_1_desc: 'Step',
    } satisfies ItemProperty;

    const selected: ItemSelectedProperty = { property, op_1_lvl: 1 };

    render(
      <PropertyCard
        selectedProperty={selected}
        onRemove={() => {}}
        onUpdate={() => {}}
        allProperties={[property]}
        armamentType="Weapon"
        otherSelectedIds={[]}
      />,
    );

    expect(screen.getByText('TP: 2')).toBeTruthy();
  });
});