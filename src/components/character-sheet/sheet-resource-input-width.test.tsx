// @vitest-environment happy-dom

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ResourceInput } from './sheet-resource-input';

describe('sheet resource input width (86e3jwn5e)', () => {
  it('widens the current value field as digits grow', () => {
    const onChange = vi.fn();
    render(
      <ResourceInput
        label="Energy"
        current={12}
        max={100}
        onChange={onChange}
        colorVariant="energy"
      />,
    );

    const input = screen.getByLabelText('Current Energy') as HTMLInputElement;
    expect(input.className).toContain('min-w-[3ch]');
    expect(input.className).not.toContain('w-12');
    expect(input.size).toBeGreaterThanOrEqual(3);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '12345' } });
    expect((screen.getByLabelText('Current Energy') as HTMLInputElement).size).toBe(5);
  });

  it('commits HP/EN on blur (86e3jwn5f)', () => {
    const onChange = vi.fn();
    render(
      <ResourceInput
        label="Health"
        current={10}
        max={20}
        onChange={onChange}
        colorVariant="health"
      />,
    );

    const input = screen.getByLabelText('Current Health');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '15' } });
    fireEvent.blur(input);

    expect(onChange).toHaveBeenCalledWith(15);
  });
});
