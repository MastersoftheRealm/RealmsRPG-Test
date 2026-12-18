// @vitest-environment happy-dom

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ValueStepper } from './value-stepper';

describe('ValueStepper global pointer release (86e3jw5p7)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stops hold-repeat after pointerup on window', () => {
    const onChange = vi.fn();
    render(<ValueStepper value={3} onChange={onChange} enableHoldRepeat />);

    const increment = screen.getByTitle('Increase');
    fireEvent.pointerDown(increment);

    vi.advanceTimersByTime(500);
    const callsAfterHold = onChange.mock.calls.length;
    expect(callsAfterHold).toBeGreaterThan(0);

    fireEvent.pointerUp(window);
    vi.advanceTimersByTime(2000);
    expect(onChange.mock.calls.length).toBe(callsAfterHold);
  });
});
