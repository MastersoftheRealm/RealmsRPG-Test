// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HowItWorksSection } from './how-it-works-section';
import { DISCORD_URL } from '@/lib/constants/site-copy';

describe('HowItWorksSection home routes (1dfe8wf68ep)', () => {
  it('keeps Find a table on Discord and adds Join Campaign and Campaigns links', () => {
    render(<HowItWorksSection />);

    const discord = screen.getByRole('link', { name: /join the discord/i });
    expect(discord.getAttribute('href')).toBe(DISCORD_URL);

    expect(screen.getByRole('link', { name: 'Join Campaign' }).getAttribute('href')).toBe(
      '/campaigns?tab=join',
    );
    expect(screen.getByRole('link', { name: 'Campaigns' }).getAttribute('href')).toBe('/campaigns');
  });
});
