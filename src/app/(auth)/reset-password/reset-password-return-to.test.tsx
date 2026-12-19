// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { routerPush } = vi.hoisted(() => ({ routerPush: vi.fn() }));
const urlReturnTo = '/campaigns?tab=join&code=ABCD1234';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
  useSearchParams: () => new URLSearchParams(`returnTo=${encodeURIComponent(urlReturnTo)}`),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
      updateUser: async () => ({ error: null }),
    },
  }),
}));

import ResetPasswordPage from './page';

describe('ResetPasswordPage returnTo (1dfe8wf68eq)', () => {
  beforeEach(() => {
    routerPush.mockClear();
  });

  it('returns to login with the invitation returnTo after a successful update', async () => {
    const user = userEvent.setup();
    render(<ResetPasswordPage />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Enter a new password')).toBeTruthy();
    });
    await user.type(screen.getByPlaceholderText('Enter a new password'), 'new-secret');
    await user.type(screen.getByPlaceholderText('Confirm your new password'), 'new-secret');
    await user.click(screen.getByRole('button', { name: 'Update Password' }));
    await waitFor(() => {
      expect(routerPush).toHaveBeenCalledWith(
        `/login?message=password_updated&returnTo=${encodeURIComponent(urlReturnTo)}`,
      );
    });
  });
});
