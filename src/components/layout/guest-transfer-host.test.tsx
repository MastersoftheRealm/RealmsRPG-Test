// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GUEST_TRANSFER_BUTTON, GUEST_TRANSFER_SHARED_DEVICE_HELPER } from '@/lib/guest-local/copy';

const pathname = vi.hoisted(() => ({ current: '/encounters' }));
const listGuestTransferItems = vi.hoisted(() => vi.fn());
const guestLocalGet = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  usePathname: () => pathname.current,
}));

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({
    user: { uid: 'user-1' },
    initialized: true,
  }),
}));

vi.mock('@/lib/guest-local', () => ({
  guestLocalGet: (...args: unknown[]) => guestLocalGet(...args),
}));

vi.mock('@/lib/guest-transfer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/guest-transfer')>();
  return {
    ...actual,
    listGuestTransferItems: () => listGuestTransferItems(),
  };
});

import { GuestTransferHost } from './guest-transfer-host';

describe('GuestTransferHost path guard (1dfe8wf68eq)', () => {
  beforeEach(() => {
    pathname.current = '/encounters';
    listGuestTransferItems.mockReset();
    guestLocalGet.mockReset();
    listGuestTransferItems.mockResolvedValue([
      { id: 'local-enc', kind: 'encounter', name: 'Batch 02 fight' },
    ]);
    sessionStorage.clear();
  });

  it('opens on a non-auth route when signed in with local items', async () => {
    render(<GuestTransferHost />);
    expect(await screen.findByText(GUEST_TRANSFER_SHARED_DEVICE_HELPER)).toBeTruthy();
    expect(screen.getByRole('button', { name: GUEST_TRANSFER_BUTTON })).toBeTruthy();
  });

  it('stays closed on /reset-password when signed in with local items', async () => {
    pathname.current = '/reset-password';
    render(<GuestTransferHost />);
    await waitFor(() => {
      expect(listGuestTransferItems).not.toHaveBeenCalled();
    });
    await expect(
      screen.findByRole('button', { name: GUEST_TRANSFER_BUTTON }, { timeout: 1000 }),
    ).rejects.toThrow();
    expect(screen.queryByText(GUEST_TRANSFER_SHARED_DEVICE_HELPER)).toBeNull();
  });
});
