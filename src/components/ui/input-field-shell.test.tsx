// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Input } from './input';
import { Textarea } from './textarea';
import { Select } from './select';

const ERROR_TEXT = 'This field is required';
const HELPER_TEXT = 'Optional hint for this field';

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

  describe('aria-describedby wiring', () => {
    it.each([
      ['Input', () => render(<Input label="Username" error={ERROR_TEXT} />)],
      ['Textarea', () => render(<Textarea label="Notes" error={ERROR_TEXT} />)],
      [
        'Select',
        () =>
          render(
            <Select
              label="Species"
              error={ERROR_TEXT}
              options={[{ value: 'elf', label: 'Elf' }]}
            />,
          ),
      ],
    ])('%s with error points aria-describedby at role=alert id ending -error', (_, renderField) => {
      const { container } = renderField();
      const alert = screen.getByRole('alert');
      const control = container.querySelector('input, textarea, select');
      expect(control?.getAttribute('aria-describedby')).toBe(alert.id);
      expect(alert.id).toMatch(/-error$/);
    });

    it.each([
      ['Input', () => render(<Input label="Username" helperText={HELPER_TEXT} />)],
      ['Textarea', () => render(<Textarea label="Notes" helperText={HELPER_TEXT} />)],
      [
        'Select',
        () =>
          render(
            <Select
              label="Species"
              helperText={HELPER_TEXT}
              options={[{ value: 'elf', label: 'Elf' }]}
            />,
          ),
      ],
    ])(
      '%s with helperText and no error points aria-describedby at helper id ending -helper',
      (_, renderField) => {
        const { container } = renderField();
        const helper = screen.getByText(HELPER_TEXT);
        const control = container.querySelector('input, textarea, select');
        expect(control?.getAttribute('aria-describedby')).toBe(helper.id);
        expect(helper.id).toMatch(/-helper$/);
      },
    );

    it.each([
      [
        'Input',
        () => render(<Input label="Username" error={ERROR_TEXT} helperText={HELPER_TEXT} />),
      ],
      [
        'Textarea',
        () => render(<Textarea label="Notes" error={ERROR_TEXT} helperText={HELPER_TEXT} />),
      ],
      [
        'Select',
        () =>
          render(
            <Select
              label="Species"
              error={ERROR_TEXT}
              helperText={HELPER_TEXT}
              options={[{ value: 'elf', label: 'Elf' }]}
            />,
          ),
      ],
    ])('%s with error and helperText prefers error id; helper p is absent', (_, renderField) => {
      const { container } = renderField();
      const alert = screen.getByRole('alert');
      const control = container.querySelector('input, textarea, select');
      expect(control?.getAttribute('aria-describedby')).toBe(alert.id);
      expect(screen.queryByText(HELPER_TEXT)).toBeNull();
    });
  });
});
