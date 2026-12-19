// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CampaignsPage from './page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/campaigns',
  useSearchParams: () => new URLSearchParams('tab=join&code=ABCD1234'),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: null, loading: false }),
  useCampaigns: () => ({ data: [], isLoading: false }),
  useCharacters: () => ({ data: [], isLoading: false }),
  useInvalidateCampaigns: () => () => undefined,
  useIsClient: () => true,
}));

describe('CampaignsPage guest sign-in wiring (1dfe8wf68ep)', () => {
  it('renders Sign in with returnTo preserving tab and invite code', () => {
    render(<CampaignsPage />);

    const signIn = screen.getByRole('link', { name: /sign in/i });
    expect(signIn.getAttribute('href')).toBe(
      '/login?returnTo=%2Fcampaigns%3Ftab%3Djoin%26code%3DABCD1234',
    );
  });
});
