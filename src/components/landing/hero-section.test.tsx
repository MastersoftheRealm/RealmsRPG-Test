// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HeroSection } from './hero-section';
import { LANDING_COPY } from '@/lib/constants/site-copy';

const useCharacters = vi.fn();
let authLoading = false;

vi.mock('next/image', () => ({
  default: (props: { alt?: string }) => <span>{props.alt ?? ''}</span>,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: null, loading: authLoading }),
  useCharacters: (options?: { enabled?: boolean }) => useCharacters(options),
}));

describe('HeroSection returning guest (1dfe8wf68ep)', () => {
  beforeEach(() => {
    authLoading = false;
    useCharacters.mockReset();
    useCharacters.mockReturnValue({ data: [] });
  });

  it('calls useCharacters only after auth loading finishes', () => {
    authLoading = true;
    useCharacters.mockReturnValue({ data: undefined });
    render(<HeroSection />);

    expect(useCharacters).toHaveBeenCalledWith({ enabled: false });
    expect(screen.queryByText(LANDING_COPY.hero.headline)).toBeNull();
    expect(screen.queryByText(LANDING_COPY.hero.returning.headline)).toBeNull();
  });

  it('shows the returning hero for a guest with a browser-saved character', () => {
    useCharacters.mockReturnValue({ data: [{ id: 'guest-1' }] });
    render(<HeroSection />);

    expect(useCharacters).toHaveBeenCalledWith({ enabled: true });
    expect(screen.getByText(LANDING_COPY.hero.returning.headline)).toBeTruthy();
    expect(screen.getByRole('link', { name: LANDING_COPY.hero.returning.primaryCta })).toBeTruthy();
    expect(screen.queryByText(LANDING_COPY.hero.headline)).toBeNull();
  });
});
