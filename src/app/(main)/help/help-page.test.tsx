// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import HelpPage from './page';
import { DISCORD_URL, FOOTER_COPY, SITE_CONTACT_EMAIL } from '@/lib/constants/site-copy';

describe('Help page and footer Learn link (1dfe8wf68ep)', () => {
  it('renders Contact email, Discord, Rules, and Resources links', () => {
    render(<HelpPage />);

    expect(screen.getByRole('heading', { name: 'Help' })).toBeTruthy();
    expect(screen.getByRole('link', { name: SITE_CONTACT_EMAIL }).getAttribute('href')).toBe(
      `mailto:${SITE_CONTACT_EMAIL}`,
    );
    expect(screen.getByRole('link', { name: 'Discord' }).getAttribute('href')).toBe(DISCORD_URL);
    expect(screen.getByRole('link', { name: 'Core Rulebook' }).getAttribute('href')).toBe('/rules');
    expect(screen.getByRole('link', { name: 'Resources' }).getAttribute('href')).toBe('/resources');
  });

  it('lists Help under the footer Learn column', () => {
    expect(FOOTER_COPY.groups.learn.links).toEqual(
      expect.arrayContaining([{ href: '/help', label: 'Help' }]),
    );
  });
});
