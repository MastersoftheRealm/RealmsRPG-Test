import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import NotFound from './not-found';

vi.mock('@/components/layout', () => ({
  Header: () => null,
  Footer: () => null,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('NotFound page (86e3jx7xy)', () => {
  it('uses readable muted decorative 404 copy', () => {
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toContain('text-text-muted');
    expect(html).not.toContain('text-surface');
    expect(html).toContain('404');
  });
});
