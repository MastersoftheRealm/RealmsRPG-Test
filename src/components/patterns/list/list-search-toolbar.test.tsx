/** @vitest-environment happy-dom */

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ListSearchToolbar } from './list-search-toolbar';

describe('ListSearchToolbar phone row', () => {
  it('gives search the full row below sm so Filters can wrap', () => {
    const { container } = render(
      <ListSearchToolbar
        search=""
        onSearchChange={() => undefined}
        placeholder="Search names, tags, descriptions..."
        filters={<p>Facet</p>}
      />,
    );

    expect(container.innerHTML).toContain('max-sm:w-full');
    expect(container.innerHTML).toContain('max-sm:flex-none');
    expect(container.innerHTML).toContain('sm:basis-auto');
    expect(container.innerHTML).toContain('sm:min-w-[200px]');
    const start = Array.from(container.querySelectorAll('div')).find((el) =>
      el.className.includes('max-sm:w-full'),
    );
    expect(start).toBeTruthy();
    expect(start?.className.split(/\s+/).includes('min-w-[200px]')).toBe(false);
  });
});
