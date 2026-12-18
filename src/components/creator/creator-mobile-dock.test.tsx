/** @vitest-environment happy-dom */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CreatorMobileDock } from './creator-mobile-dock';
import { CreatorSummaryPanel } from './creator-summary-panel';

function renderDock(onSave = vi.fn()) {
  const sidebar = (
    <CreatorSummaryPanel
      title="Power Summary"
      costStats={[
        { label: 'Energy Cost', value: 12, color: 'energy' },
        { label: 'Training Points', value: 8, color: 'tp' },
      ]}
    />
  );

  const view = render(
    <div data-creator-page>
      <label>
        Name
        <input aria-label="Power name" />
      </label>
      <button type="button">Add part</button>
      <CreatorMobileDock sidebar={sidebar} onSave={onSave} saving={false} />
    </div>,
  );

  return { ...view, onSave };
}

describe('CreatorMobileDock', () => {
  it('reads live cost values from the existing CreatorSummaryPanel costStats', () => {
    renderDock();
    const dock = document.querySelector('[data-creator-mobile-dock]');
    expect(dock?.textContent).toContain('Energy Cost');
    expect(dock?.textContent).toContain('Training Points');
    expect(dock?.textContent).toContain('12');
    expect(dock?.textContent).toContain('8');
  });

  it('calls the same Save handler from the dock Save button', () => {
    const { onSave } = renderDock();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('toggles the summary sheet from Summary', () => {
    renderDock();
    expect(screen.queryByRole('region', { name: 'Summary' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Summary' }));
    expect(screen.getByRole('region', { name: 'Summary' })).toBeTruthy();
    expect(screen.getByText('Power Summary')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Summary' }));
    expect(screen.queryByRole('region', { name: 'Summary' })).toBeNull();
  });

  it('hides on text input focus and restores on blur', async () => {
    renderDock();
    const dock = document.querySelector('[data-creator-mobile-dock]');
    const input = screen.getByLabelText('Power name');
    expect(dock?.getAttribute('data-keyboard-hidden')).toBe('false');

    fireEvent.focusIn(input);
    expect(dock?.getAttribute('data-keyboard-hidden')).toBe('true');

    fireEvent.focusOut(input);
    input.blur();
    await waitFor(() => {
      expect(dock?.getAttribute('data-keyboard-hidden')).toBe('false');
    });
  });

  it('restores when focus moves from a text field to a non-text control', () => {
    renderDock();
    const dock = document.querySelector('[data-creator-mobile-dock]');
    const input = screen.getByLabelText('Power name');
    const addPart = screen.getByRole('button', { name: 'Add part' });

    fireEvent.focusIn(input);
    expect(dock?.getAttribute('data-keyboard-hidden')).toBe('true');

    fireEvent.focusIn(addPart);
    expect(dock?.getAttribute('data-keyboard-hidden')).toBe('false');
  });

  it('stays visible when focus is inside the dock or summary sheet', () => {
    renderDock();
    const dock = document.querySelector('[data-creator-mobile-dock]');
    fireEvent.click(screen.getByRole('button', { name: 'Summary' }));

    fireEvent.focusIn(screen.getByRole('button', { name: 'Save' }));
    expect(dock?.getAttribute('data-keyboard-hidden')).toBe('false');

    const sheet = screen.getByRole('region', { name: 'Summary' });
    fireEvent.focusIn(sheet);
    expect(dock?.getAttribute('data-keyboard-hidden')).toBe('false');
  });
});
