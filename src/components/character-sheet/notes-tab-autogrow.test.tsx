// @vitest-environment happy-dom

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SheetNoteField } from './notes-tab';

describe('sheet note textarea autogrow (86e3jwn5h)', () => {
  it('grows textarea height when content increases', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SheetNoteField value="" onChange={onChange} placeholder="Notes" label="General Notes" />,
    );

    const textarea = screen.getByLabelText('General Notes') as HTMLTextAreaElement;
    expect(textarea.className).toContain('resize-none');
    expect(textarea.className).toContain('overflow-hidden');

    Object.defineProperty(textarea, 'scrollHeight', {
      configurable: true,
      value: 48,
    });
    fireEvent.change(textarea, { target: { value: 'Line one\nLine two' } });
    expect(textarea.style.height).toBe('48px');

    Object.defineProperty(textarea, 'scrollHeight', {
      configurable: true,
      value: 96,
    });
    rerender(
      <SheetNoteField
        value="Line one\nLine two\nLine three"
        onChange={onChange}
        placeholder="Notes"
        label="General Notes"
      />,
    );
    fireEvent.change(screen.getByLabelText('General Notes'), {
      target: { value: 'Line one\nLine two\nLine three' },
    });
    expect((screen.getByLabelText('General Notes') as HTMLTextAreaElement).style.height).toBe(
      '96px',
    );
  });
});
