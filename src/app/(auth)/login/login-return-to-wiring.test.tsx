// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LOGIN_REDIRECT_SESSION_KEY } from '@/lib/auth/auth-page-client';

const routerPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/app/(auth)/auth-actions', () => ({
  loginWithPasswordAction: vi.fn(async () => ({ success: true as const })),
  setAuthRememberMeAction: vi.fn(async () => {}),
  resendConfirmationAction: vi.fn(),
}));

vi.mock('@/lib/guest-encounter-migration', () => ({
  hasGuestEncountersToMigrate: () => false,
  migrateGuestEncountersOnSignIn: vi.fn(),
}));

vi.mock('@/lib/guest-character-migration', () => ({
  hasGuestCharactersToMigrate: () => false,
  migrateGuestCharactersOnSignIn: vi.fn(),
}));

vi.mock('@/components/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/auth')>();
  return {
    ...actual,
    AuthTurnstile: () => null,
  };
});

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import LoginPage from './page';

describe('LoginPage return-to wiring (1dfe8wf68ep PR 1b)', () => {
  beforeEach(() => {
    routerPush.mockClear();
    sessionStorage.clear();
  });

  it('reads session loginRedirect before clearing on password sign-in success', async () => {
    sessionStorage.setItem(LOGIN_REDIRECT_SESSION_KEY, '/codex?tab=feats');

    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByPlaceholderText('Enter your email'), 'user@example.com');
    await user.type(screen.getByPlaceholderText('Enter your password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(routerPush).toHaveBeenCalledWith('/codex?tab=feats');
    });
    expect(sessionStorage.getItem(LOGIN_REDIRECT_SESSION_KEY)).toBeNull();
  });
});
