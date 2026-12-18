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
