/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UnifiedSelectionModalFooter } from './unified-selection-modal-footer';

const baseProps = {
  selectedItems: [],
  selectedCount: 0,
  itemLabel: 'feat',
  onRequestClose: () => {},
  onConfirm: () => {},
  isConfirmDisabled: true,
  confirmLabel: 'Add Selected',
};

describe('UnifiedSelectionModalFooter hairline', () => {
  it('hides the hairline on short lists', () => {
    render(<UnifiedSelectionModalFooter {...baseProps} showDivider={false} />);
    const footer = screen.getByText('0 feats selected').closest('[data-scroll-divider]');
    expect(footer?.getAttribute('data-scroll-divider')).toBe('hidden');
    expect(footer?.className).not.toContain('border-t');
  });

  it('hides the hairline when a long list is scrolled to the bottom', () => {
    render(<UnifiedSelectionModalFooter {...baseProps} showDivider={false} />);
    const footer = screen.getByText('0 feats selected').closest('[data-scroll-divider]');
    expect(footer?.className).not.toContain('border-t');
  });

  it('shows the hairline when the list can scroll and is not at the bottom', () => {
    render(<UnifiedSelectionModalFooter {...baseProps} showDivider />);
    const footer = screen.getByText('0 feats selected').closest('[data-scroll-divider]');
    expect(footer?.getAttribute('data-scroll-divider')).toBe('visible');
    expect(footer?.className).toContain('border-t');
    expect(footer?.className).toContain('pt-3');
  });
});
