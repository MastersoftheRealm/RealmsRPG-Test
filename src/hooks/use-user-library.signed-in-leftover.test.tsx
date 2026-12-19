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

const apiFetch = vi.hoisted(() => vi.fn());

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: () => ({ user: { uid: 'user-1' } }),
}));

vi.mock('@/lib/api-client', () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

describe('useUserLibrary signed-in leftover local- designs', () => {
  beforeEach(() => {
    installGuestLocalMemoryBackend();
    apiFetch.mockReset();
    apiFetch.mockResolvedValue([{ id: 'cloud-power-1', name: 'Cloud Bolt' }]);
  });

  afterEach(() => {
    uninstallGuestLocalMemoryBackend();
  });

  it('concatenates leftover local- library rows before cloud rows', async () => {
    const localId = await saveGuestLibraryDesign('powers', { name: 'Leftover Bolt' });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useUserPowers(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((row) => row.id)).toEqual([localId, 'cloud-power-1']);
    expect(apiFetch).toHaveBeenCalled();
  });
});
