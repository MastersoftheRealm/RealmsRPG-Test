import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AdvancedCalculationsPanel } from './advanced-calculations-panel';

describe('AdvancedCalculationsPanel layout (86e3jx9gj)', () => {
  it('lets a long calculation value wrap instead of staying shrink-0', () => {
    const html = renderToStaticMarkup(
      <AdvancedCalculationsPanel
        groups={[
          {
            title: 'Combined Energy',
            rows: [
              {
                label: 'Duration extra',
                value: '+75%',
                note: 'of duration-affected Energy',
              },
            ],
          },
        ]}
      />,
    );

    expect(html).toContain('flex flex-wrap items-baseline justify-between');
    expect(html).toContain('max-w-full min-w-0 text-right');
    expect(html).not.toContain('shrink-0 text-right');
  });
});
