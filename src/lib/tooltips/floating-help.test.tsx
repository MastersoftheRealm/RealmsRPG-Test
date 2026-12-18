/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Modal } from '@/components/ui/modal';
import { FloatingHelpPanel, useFloatingHelpPopover } from './floating-help';

function OpenHelpPanel({ label }: { label: string }) {
  const popover = useFloatingHelpPopover({
    open: true,
    onOpenChange: () => {},
    placement: 'top',
  });

  return (
    <FloatingHelpPanel
      refs={popover.refs}
      floatingStyles={popover.floatingStyles}
      transitionStyles={{ ...popover.transitionStyles, opacity: 0.4 }}
      isMounted
      context={popover.context}
      arrowRef={popover.arrowRef}
      getFloatingProps={(userProps) => (userProps ?? {}) as Record<string, unknown>}
    >
      {label}
    </FloatingHelpPanel>
  );
}

describe('FloatingHelpPanel layering', () => {
  it('renders above modal stacking with an opaque surface', () => {
    render(
      <>
        <Modal isOpen onClose={() => {}} title="Picker">
          Modal body
        </Modal>
        <OpenHelpPanel label="Help above modal" />
      </>,
    );

    const panel = screen.getByText('Help above modal').closest('.z-tooltip');
    expect(panel).not.toBeNull();
    expect(panel?.className).toContain('bg-surface');
    expect(panel?.className).not.toContain('z-popover');
    expect((panel as HTMLElement).style.opacity).toBe('1');
    expect(screen.getByRole('dialog').parentElement?.className).toContain('z-modal');
  });
});
