/** @vitest-environment happy-dom */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CollapsibleSection } from './collapsible-section';

const POWER_PARTS_SUMMARY = 'Attack / Potency Increase';

describe('CollapsibleSection subtitle and collapsedSummary contract', () => {
  it('shows subtitle and collapsedSummary on separate lines while collapsed', () => {
    render(
      <CollapsibleSection
        title="Feats"
        subtitle="Special abilities and traits"
        collapsedSummary="2 feats"
      >
        Body
      </CollapsibleSection>,
    );

    const subtitle = screen.getByText('Special abilities and traits');
    const summary = screen.getByText('2 feats');
    expect(subtitle.tagName).toBe('P');
    expect(summary.tagName).toBe('P');
    expect(subtitle).not.toBe(summary);
    expect(subtitle.nextElementSibling).toBe(summary);
  });

  it('shows subtitle only while expanded', () => {
    render(
      <CollapsibleSection
        title="Feats"
        subtitle="Special abilities and traits"
        collapsedSummary="2 feats"
        defaultExpanded
      >
        Body
      </CollapsibleSection>,
    );

    expect(screen.getByText('Special abilities and traits')).toBeTruthy();
    expect(screen.queryByText('2 feats')).toBeNull();
  });

  it('keeps a summary-only caller unchanged while collapsed', () => {
    render(
      <CollapsibleSection title="Power Parts (1)" collapsedSummary={POWER_PARTS_SUMMARY}>
        Body
      </CollapsibleSection>,
    );

    expect(screen.getByText(POWER_PARTS_SUMMARY)).toBeTruthy();
    expect(screen.queryByText('Special abilities and traits')).toBeNull();
  });

  it('wraps rightSlot onto its own row below sm so the title column is not crushed', () => {
    const { container } = render(
      <CollapsibleSection
        title="Power Parts (1)"
        collapsedSummary="True Sonic Damage"
        rightSlot={
          <>
            <span>3 EN</span>
            <button type="button">Add Part</button>
          </>
        }
      >
        Body
      </CollapsibleSection>,
    );

    const header = container.querySelector('.relative.z-10');
    expect(header?.className).toContain('max-sm:flex-wrap');

    const rightSlot = Array.from(container.querySelectorAll('div')).find((el) =>
      el.className.includes('max-sm:basis-full'),
    );
    expect(rightSlot).toBeTruthy();
    expect(rightSlot?.className).toContain('max-sm:order-last');
    expect(rightSlot?.className).toContain('max-sm:w-full');
    expect(rightSlot?.className).toContain('max-sm:flex-wrap');
    expect(rightSlot?.className).toContain('max-sm:pt-1');

    const chevronCol = Array.from(container.querySelectorAll('div')).find((el) =>
      el.className.includes('sm:min-w-[5.75rem]'),
    );
    expect(chevronCol).toBeTruthy();
    expect(chevronCol?.className).toContain('max-sm:ml-auto');
    expect(chevronCol?.className.split(/\s+/).includes('min-w-[5.75rem]')).toBe(false);
  });

  it('wraps a long collapsed Power Parts summary instead of truncating it', () => {
    const { container } = render(
      <div style={{ width: 390 }}>
        <CollapsibleSection title="Power Parts (1)" collapsedSummary={POWER_PARTS_SUMMARY}>
          Body
        </CollapsibleSection>
      </div>,
    );

    const summary = screen.getByText(POWER_PARTS_SUMMARY);
    expect(summary.className).toContain('break-words');
    expect(summary.className).not.toContain('truncate');
    expect(container.querySelector('.truncate')).toBeNull();
    expect(summary.textContent).toBe(POWER_PARTS_SUMMARY);
  });

  it('hides the collapsed summary after expand and restores it after collapse', () => {
    render(
      <CollapsibleSection
        title="Inventory"
        subtitle="Weapons, armor, shields, and equipment"
        collapsedSummary="Longsword"
      >
        Body
      </CollapsibleSection>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Expand Inventory' }));
    expect(screen.getByText('Weapons, armor, shields, and equipment')).toBeTruthy();
    expect(screen.queryByText('Longsword')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Collapse Inventory' }));
    expect(screen.getByText('Weapons, armor, shields, and equipment')).toBeTruthy();
    expect(screen.getByText('Longsword')).toBeTruthy();
  });
});
