/** @vitest-environment happy-dom */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TableScroll } from './table-scroll';

describe('TableScroll keyboard accessibility', () => {
  it('is a named, focusable region with a visible keyboard focus ring', () => {
    render(
      <TableScroll>
        <table>
          <tbody>
            <tr>
              <td>Wide cell</td>
            </tr>
          </tbody>
        </table>
      </TableScroll>,
    );

    const region = screen.getByRole('region', { name: 'Scrollable table' });
    expect(region.tabIndex).toBe(0);
    expect(region.className).toContain('focus-visible:outline-none');
    expect(region.className).toContain('focus-visible:ring-2');
  });

  it('lets callers override the accessible name', () => {
    render(
      <TableScroll aria-label="Rules chapter table">
        <table>
          <tbody>
            <tr>
              <td>Wide cell</td>
            </tr>
          </tbody>
        </table>
      </TableScroll>,
    );

    expect(screen.getByRole('region', { name: 'Rules chapter table' })).toBeTruthy();
  });
});
