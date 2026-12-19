// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const guestLocalStorageWarning = vi.hoisted(() => vi.fn());

vi.mock('@/lib/guest-local', () => ({
  guestLocalStorageWarning: () => guestLocalStorageWarning(),
}));

import { GuestStorageAlert } from './guest-storage-alert';

describe('GuestStorageAlert (1dfe8wf68eq)', () => {
  afterEach(() => {
    guestLocalStorageWarning.mockReset();
  });

  it('surfaces an unexpected storage error instead of hiding it', async () => {
    guestLocalStorageWarning.mockRejectedValueOnce(new Error('IndexedDB exploded'));
    render(<GuestStorageAlert />);
    await waitFor(() => {
      expect(screen.getByText('IndexedDB exploded')).toBeTruthy();
    });
  });
});
