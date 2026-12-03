// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ValueStepper } from '@/components/patterns';

function incrementButton() {
  const button = screen.getAllByRole('button').find((btn) => btn.textContent === '+');
  expect(button).toBeTruthy();
  return button!;
}

describe('creator section stepper caps (PR A)', () => {
  it('keeps range and area caps at 10', () => {
    const onRange = vi.fn();
    const onArea = vi.fn();
    const { unmount } = render(
      <ValueStepper value={10} onChange={onRange} label="Range:" min={0} max={10} />,
    );
    fireEvent.click(incrementButton());
    expect(onRange).not.toHaveBeenCalled();
    expect(incrementButton()).toHaveProperty('disabled', true);
    unmount();
    render(<ValueStepper value={10} onChange={onArea} label="Level:" min={1} max={10} />);
    fireEvent.click(incrementButton());
    expect(onArea).not.toHaveBeenCalled();
    expect(incrementButton()).toHaveProperty('disabled', true);
  });

  it('does not cap dice-count steppers', () => {
    const onChange = vi.fn();
    render(<ValueStepper value={25} onChange={onChange} label="Dice:" min={0} />);
    fireEvent.click(incrementButton());
    expect(onChange).toHaveBeenCalledWith(26);
  });
});
