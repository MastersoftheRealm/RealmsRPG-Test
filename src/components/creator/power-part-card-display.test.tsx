/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PowerPart } from '@/hooks/codex-types';
import { PowerPartCard } from './power-part-card';

function part(partial: Partial<PowerPart> & Pick<PowerPart, 'id' | 'name'>): PowerPart {
  return {
    description: partial.description ?? partial.name,
    category: partial.category ?? 'Test',
    mechanic: true,
    base_en: 0,
    base_tp: 0,
    percentage: false,
    duration: false,
    ...partial,
  };
}

const noop = () => {};

describe('PowerPartCard display (86e3jx9ge / 86e3jtt7p)', () => {
  it('labels a part defense as can-target, not as the power target', () => {
    const mightPart = part({
      id: 'might-test',
      name: 'Speak with the Dead',
      defense: ['Might'],
    });

    render(
      <PowerPartCard
        selectedPart={{
          part: mightPart,
          op_1_lvl: 0,
          op_2_lvl: 0,
          op_3_lvl: 0,
          selectedCategory: 'any',
        }}
        onRemove={noop}
        onUpdate={noop}
        allParts={[mightPart]}
      />,
    );

    expect(screen.getByText('Can target: Might')).toBeTruthy();
    expect(screen.queryByText(/^Targets /)).toBeNull();
  });

  it('shows percentage base and option as percents, not flat Energy', () => {
    const percentagePart = part({
      id: 'pct',
      name: 'Sphere of Effect',
      base_en: 1.25,
      percentage: true,
      op_1_desc: 'Larger area',
      op_1_en: 0.125,
    });

    const { container } = render(
      <PowerPartCard
        selectedPart={{
          part: percentagePart,
          op_1_lvl: 1,
          op_2_lvl: 0,
          op_3_lvl: 0,
          selectedCategory: 'any',
        }}
        onRemove={noop}
        onUpdate={noop}
        allParts={[percentagePart]}
      />,
    );

    const html = container.innerHTML;
    expect(html).toContain('+25%');
    expect(html).toContain('+12.5%');
    expect(html).not.toMatch(/EN:\s*1\.25/);
    expect(html).not.toMatch(/EN 1\.25/);
  });
});
