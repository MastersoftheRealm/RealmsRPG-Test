/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ConfirmActionModal } from './confirm-action-modal';

describe('ConfirmActionModal (86e3jym90)', () => {
  it('keeps library delete/duplicate confirms as centered sm dialogs, not full-screen mobile', () => {
    render(
      <ConfirmActionModal
        isOpen
        onConfirm={() => {}}
        onClose={() => {}}
        title="Delete Bolt?"
        description="This cannot be undone."
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('max-w-sm');
    expect(dialog.className).not.toContain('rounded-none');
    expect(dialog.className).not.toContain('inset-0 flex h-full');
  });
});
