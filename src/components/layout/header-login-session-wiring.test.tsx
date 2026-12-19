// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOGIN_REDIRECT_SESSION_KEY } from '@/lib/auth/auth-page-client';
import { Header } from './header';

vi.mock('next/image', () => ({
  default: (props: { alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={props.alt} />
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/campaigns',
}));

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ user: null, signOut: vi.fn() }),
}));

vi.mock('@/hooks/use-admin', () => ({
  useAdmin: () => ({ isAdmin: false }),
}));

vi.mock('@/hooks/use-profile', () => ({
  useProfile: () => ({ profile: null }),
}));

describe('Header login redirect session wiring (1dfe8wf68ep)', () => {
  const sessionStore = new Map<string, string>();

  beforeEach(() => {
    sessionStore.clear();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => sessionStore.get(key) ?? null,
      setItem: (key: string, value: string) => {
        sessionStore.set(key, value);
      },
      removeItem: (key: string) => {
        sessionStore.delete(key);
      },
      clear: () => sessionStore.clear(),
      key: () => null,
      length: 0,
    } satisfies Storage);

    vi.stubGlobal('location', {
      ...window.location,
      pathname: '/campaigns',
      search: '?tab=join',
      href: 'http://localhost/campaigns?tab=join',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores pathname + search in sessionStorage when header Login is clicked', () => {
    render(<Header />);

    const loginLink = screen.getByRole('link', { name: /^login$/i });
    expect(loginLink.getAttribute('data-login-link')).toBe('header');

    fireEvent.click(loginLink);

    expect(sessionStorage.getItem(LOGIN_REDIRECT_SESSION_KEY)).toBe('/campaigns?tab=join');
  });
});