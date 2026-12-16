/** @vitest-environment happy-dom */
import React, { useCallback, useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ItemProperty } from '@/hooks';
import { ItemCreatorEditorAbilityProperties } from './item-creator-editor-ability-properties';
import type { ItemSelectedProperty } from './item-creator-bootstrap';
import type { ItemSectionCosts } from './item-creator-cost-derivation';

vi.mock('@/components/patterns', () => ({
  ValueStepper: ({ label }: { label: string }) => <span data-testid="value-stepper">{label}</span>,
  SectionCostBadge: () => null,
}));

vi.mock('@/components/creator', () => ({
  CollapsibleSection: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));

const catalog = [
  { id: 9001, name: 'Critical Range', type: 'weapon', description: 'Critical Range description' },
  {
    id: 9002,
    name: 'Finesse',
    type: 'weapon',
    description: 'Finesse description',
    op_1_desc: 'Step',
  },
] as unknown as ItemProperty[];

const zero = { totalIP: 0, totalTP: 0, totalCurrency: 0 };
const itemSectionCosts: ItemSectionCosts = {
  handedness: zero,
  range: zero,
  abilityUtilized: zero,
  damage: zero,
  damageReduction: zero,
  agilityReduction: zero,
  criticalRange: zero,
  shieldDR: zero,
  shieldDamage: zero,
  abilityReq: zero,
};

function PropertyListHarness() {
  const [selectedProperties, setSelectedProperties] = useState<ItemSelectedProperty[]>(() =>
    catalog.map((property) => ({ property, op_1_lvl: 0 })),
  );

  const onRemoveProperty = useCallback((index: number) => {
    setSelectedProperties((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  return (
    <ItemCreatorEditorAbilityProperties
      armamentType="Weapon"
      abilityRequirement={null}
      onAbilityRequirementChange={() => {}}
      abilityReqSummary=""
      selectedProperties={selectedProperties}
      itemProperties={catalog}
      propertiesSummary=""
      onAddProperty={() => {}}
      onRemoveProperty={onRemoveProperty}
      onUpdateProperty={() => {}}
      itemSectionCosts={itemSectionCosts}
    />
  );
}

function cardRegion(propertyName: string) {
  const heading = screen.getByRole('button', { name: new RegExp(propertyName) });
  return heading.closest('.overflow-hidden') as HTMLElement;
}

function expectCardExpanded(propertyName: string, expanded: boolean) {
  const region = cardRegion(propertyName);
  const propertySelect = within(region).queryByRole('combobox', { name: 'Property' });
  if (expanded) {
    expect(propertySelect, `${propertyName} should stay expanded`).toBeTruthy();
  } else {
    expect(propertySelect, `${propertyName} should be collapsed`).toBeNull();
  }
}

describe('ItemCreatorEditorAbilityProperties property list keys (VC172-02)', () => {
  it('keeps the expanded second property card after removing the first', async () => {
    const user = userEvent.setup();
    render(<PropertyListHarness />);

    expectCardExpanded('Critical Range', true);
    expectCardExpanded('Finesse', true);

    await user.click(screen.getByRole('button', { name: /Critical Range/ }));
    expectCardExpanded('Critical Range', false);
    expectCardExpanded('Finesse', true);

    const criticalCard = cardRegion('Critical Range');
    await user.click(within(criticalCard).getByRole('button', { name: 'Remove property' }));

    expect(screen.queryByRole('button', { name: /Critical Range/ })).toBeNull();
    expectCardExpanded('Finesse', true);
  });
});
