// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOGIN_REDIRECT_SESSION_KEY } from '@/lib/auth/auth-page-client';
import { loginWithPasswordAction, setAuthRememberMeAction } from '@/app/(auth)/auth-actions';
import LoginPage from './page';

const urlReturnTo = '/campaigns?tab=join&code=ABCD1234';

const { routerPush, useUrlReturnTo } = vi.hoisted(() => ({
  routerPush: vi.fn(),
  useUrlReturnTo: { current: true },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn() }),
  useSearchParams: () => {
    if (useUrlReturnTo.current) {
      return new URLSearchParams(`returnTo=${encodeURIComponent(urlReturnTo)}`);
    }
    return new URLSearchParams();
  },
}));

vi.mock('@/hooks/use-auth-captcha', () => ({
  useAuthCaptcha: () => ({
    captchaReady: true,
    captchaBlockMessage: null,
    captchaOptions: {},
    captchaResetKey: 0,
    setCaptchaToken: vi.fn(),
    resetCaptcha: vi.fn(),
  }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({}),
}));

vi.mock('@/app/(auth)/auth-actions', () => ({
  loginWithPasswordAction: vi.fn(),
  setAuthRememberMeAction: vi.fn(),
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

describe('LoginPage returnTo wiring (1dfe8wf68ep)', () => {
  const sessionStore = new Map<string, string>();
  let setItemSpy: ReturnType<typeof vi.fn<(key: string, value: string) => void>>;

  beforeEach(() => {
    useUrlReturnTo.current = true;
    routerPush.mockClear();
    sessionStore.clear();
    setItemSpy = vi.fn((key: string, value: string) => {
      sessionStore.set(key, value);
    });
    sessionStore.set(LOGIN_REDIRECT_SESSION_KEY, '/encounters');

    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => sessionStore.get(key) ?? null,
      setItem: setItemSpy,
      removeItem: (key: string) => {
        sessionStore.delete(key);
      },
      clear: () => sessionStore.clear(),
      key: () => null,
      length: 0,
    } satisfies Storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('Create one link carries URL returnTo without writing returnTo to sessionStorage', () => {
    render(<LoginPage />);

    const createOne = screen.getByRole('link', { name: /create one/i });
    expect(createOne.getAttribute('href')).toBe(
      `/register?returnTo=${encodeURIComponent(urlReturnTo)}`,
    );

    const loginRedirectWrites = setItemSpy.mock.calls.filter(
      (call) => call[0] === LOGIN_REDIRECT_SESSION_KEY,
    );
    expect(loginRedirectWrites).toHaveLength(0);
  });
});

describe('LoginPage return-to wiring (1dfe8wf68ep PR 1b)', () => {
  beforeEach(() => {
    useUrlReturnTo.current = false;
    routerPush.mockClear();
    sessionStorage.clear();
    vi.mocked(loginWithPasswordAction).mockResolvedValue({ success: true });
    vi.mocked(setAuthRememberMeAction).mockResolvedValue(undefined);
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