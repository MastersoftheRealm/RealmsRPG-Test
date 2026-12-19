/** @vitest-environment happy-dom */
import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUserPowers } from './use-user-library';
import {
  installGuestLocalMemoryBackend,
  uninstallGuestLocalMemoryBackend,
} from '@/test-helpers/guest-local-memory';
import { saveGuestLibraryDesign } from '@/lib/guest-local';

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: () => ({ user: null }),
}));

vi.mock('@/lib/api-client', () => ({
  apiFetch: vi.fn(async () => {
    throw new Error('guest library must not call the API');
  }),
}));

describe('useUserLibrary guest designs', () => {
  beforeEach(() => {
    installGuestLocalMemoryBackend();
  });

  afterEach(() => {
    uninstallGuestLocalMemoryBackend();
  });

  it('lists guest powers from the on-device store for ?edit= reopen', async () => {
    const id = await saveGuestLibraryDesign('powers', { name: 'Guest Bolt' });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useUserPowers(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.some((row) => row.id === id && row.name === 'Guest Bolt')).toBe(
      true,
    );
  });
});
