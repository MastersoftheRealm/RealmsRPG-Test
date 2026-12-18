// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PointStatus } from './point-status';

describe('PointStatus remaining display', () => {
  it('shows negative remaining for 27 spent of 25', () => {
    render(<PointStatus total={25} spent={27} label="Training Points" variant="inline" />);
    expect(screen.getByText('-2')).toBeTruthy();
  });

  it('shows compact remaining overspend styling when remaining is negative', () => {
    const { container } = render(
      <PointStatus total={5} spent={6} variant="compact" metric="remaining" />,
    );
    expect(screen.getByText('-1 / 5')).toBeTruthy();
    expect(container.textContent).toContain('-1 / 5');
    const pill = container.firstElementChild;
    expect(pill?.className).toContain('bg-danger-light');
    expect(pill?.className).toContain('text-danger-fg');
  });

  it('floors remaining at 0 only when clampRemainingAtZero is set', () => {
    const { container } = render(
      <PointStatus
        total={25}
        spent={27}
        label="Training Points"
        variant="inline"
        clampRemainingAtZero={true}
      />,
    );
    const bold = container.querySelector('.font-bold');
    expect(bold?.textContent).toBe('0');
  });
});
