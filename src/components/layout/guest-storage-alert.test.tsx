// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GUEST_STORAGE_UNEXPECTED_MESSAGE } from '@/lib/guest-local/copy';

const guestLocalStorageWarning = vi.hoisted(() => vi.fn());

vi.mock('@/lib/guest-local', () => ({
  guestLocalStorageWarning: () => guestLocalStorageWarning(),
}));

import { GuestStorageAlert } from './guest-storage-alert';

describe('GuestStorageAlert (1dfe8wf68eq)', () => {
  afterEach(() => {
    guestLocalStorageWarning.mockReset();
  });

  it('surfaces an unexpected storage error with player fallback copy', async () => {
    guestLocalStorageWarning.mockRejectedValueOnce(new Error('IndexedDB exploded'));
    render(<GuestStorageAlert />);
    await waitFor(() => {
      expect(screen.getByText(GUEST_STORAGE_UNEXPECTED_MESSAGE)).toBeTruthy();
    });
    expect(screen.getByText("Couldn't save changes on this device. Try again.")).toBeTruthy();
    expect(screen.queryByText(/IndexedDB/i)).toBeNull();
  });
});
