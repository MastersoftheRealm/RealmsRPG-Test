/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Modal } from './modal';

describe('Modal close button title row', () => {
  it('places the close control in the title flex row so long titles do not sit under it', () => {
    render(
      <Modal
        isOpen
        onClose={() => {}}
        title="A very long modal title that used to run under the absolutely positioned close button"
      >
        Body
      </Modal>,
    );

    const close = screen.getByRole('button', { name: 'Close modal' });
    const title = screen.getByRole('heading', {
      name: 'A very long modal title that used to run under the absolutely positioned close button',
    });
    const titleRow = title.closest('.flex');

    expect(titleRow).not.toBeNull();
    expect(titleRow?.contains(close)).toBe(true);
    expect(close.className).not.toContain('absolute');
    expect(titleRow?.className).toContain('items-start');
  });

  it('keeps the close control aligned when the modal has no title', () => {
    render(
      <Modal isOpen onClose={() => {}} titleA11y="Untitled dialog">
        Body
      </Modal>,
    );

    const close = screen.getByRole('button', { name: 'Close modal' });
    expect(close.className).not.toContain('absolute');
    expect(close.parentElement?.className).toContain('justify-end');
  });

  it('keeps default footer inset for callers that do not own footer spacing', () => {
    render(
      <Modal
        isOpen
        onClose={() => {}}
        title="Confirm"
        footer={<button type="button">Save</button>}
      >
        Body
      </Modal>,
    );

    const save = screen.getByRole('button', { name: 'Save' });
    expect(save.parentElement?.className).toContain('px-4');
    expect(save.parentElement?.className).toContain('pt-3');
  });
});
