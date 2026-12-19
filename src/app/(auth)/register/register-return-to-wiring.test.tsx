// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOGIN_REDIRECT_SESSION_KEY } from '@/lib/auth/auth-page-client';
import RegisterPage from './page';

const urlReturnTo = '/campaigns?tab=join&code=ABCD1234';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(`returnTo=${encodeURIComponent(urlReturnTo)}`),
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
  signUpAction: vi.fn(),
  resendConfirmationAction: vi.fn(),
}));

vi.mock('@/app/(auth)/actions', () => ({
  createUserProfileAction: vi.fn(),
}));

describe('RegisterPage returnTo wiring (1dfe8wf68ep)', () => {
  const sessionStore = new Map<string, string>();
  let setItemSpy: ReturnType<typeof vi.fn<(key: string, value: string) => void>>;

  beforeEach(() => {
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

  it('Sign in link carries URL returnTo without writing returnTo to sessionStorage', () => {
    render(<RegisterPage />);

    const signIn = screen.getByRole('link', { name: /^sign in$/i });
    expect(signIn.getAttribute('href')).toBe(
      `/login?returnTo=${encodeURIComponent(urlReturnTo)}`,
    );

    const loginRedirectWrites = setItemSpy.mock.calls.filter(
      (call) => call[0] === LOGIN_REDIRECT_SESSION_KEY,
    );
    expect(loginRedirectWrites).toHaveLength(0);
  });
});