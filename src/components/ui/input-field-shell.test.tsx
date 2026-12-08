// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Input } from './input';
import { Textarea } from './textarea';
import { Select } from './select';

const ERROR_TEXT = 'This field is required';

describe('labeled field shell (label / error / helper)', () => {
  it('Input error is announced with role="alert"', () => {
    render(<Input label="Username" error={ERROR_TEXT} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(ERROR_TEXT);
    expect(alert.className).toContain('text-danger-fg');
  });

  it('Textarea error is announced with role="alert"', () => {
    render(<Textarea label="Notes" error={ERROR_TEXT} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(ERROR_TEXT);
  });

  it('Select error is announced with role="alert"', () => {
    render(
      <Select label="Species" error={ERROR_TEXT} options={[{ value: 'elf', label: 'Elf' }]} />,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(ERROR_TEXT);
  });

  it('Input keeps h-10 control chrome', () => {
    const { container } = render(<Input label="Username" />);
    const input = container.querySelector('input');
    expect(input?.className).toContain('h-10');
  });

  it('Textarea keeps min-h-[100px] control chrome', () => {
    const { container } = render(<Textarea label="Notes" />);
    const textarea = container.querySelector('textarea');
    expect(textarea?.className).toContain('min-h-[100px]');
  });

  it('Select keeps appearance-none control chrome', () => {
    const { container } = render(
      <Select label="Species" options={[{ value: 'elf', label: 'Elf' }]} />,
    );
    const select = container.querySelector('select');
    expect(select?.className).toContain('appearance-none');
  });
});
