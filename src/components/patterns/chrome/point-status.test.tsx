// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PointStatus } from './point-status';

describe('PointStatus remaining display', () => {
  it('shows negative remaining for 27 spent of 25', () => {
    render(<PointStatus total={25} spent={27} label="Training Points" variant="inline" />);
    expect(screen.getByText('-2')).toBeTruthy();
  });

  it('uses neutral shell classes for subtle emphasis while in budget', () => {
    const { container } = render(
      <PointStatus total={126} spent={15} variant="compact" emphasis="subtle" metric="remaining" />,
    );
    const pill = container.querySelector('span');
    expect(pill?.className).toContain('bg-surface-alt');
    expect(pill?.className).not.toContain('bg-warning-light');
    expect(pill?.className).not.toContain('bg-success-light');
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
