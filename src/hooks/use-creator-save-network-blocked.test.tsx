/** @vitest-environment happy-dom */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCreatorSave } from './use-creator-save';

const libraryMocks = vi.hoisted(() => ({
  saveToLibrary: vi.fn(),
}));

vi.mock('@/components/ui', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/hooks/use-admin', () => ({
  useAdmin: () => ({ isAdmin: false }),
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: () => ({ user: { uid: 'user-1' } }),
}));

vi.mock('@/services/library-service', () => ({
  saveToLibrary: libraryMocks.saveToLibrary,
  saveToOfficialLibrary: vi.fn(),
  findLibraryItemsByName: vi.fn(async () => []),
  findOfficialLibraryItemByName: vi.fn(),
}));

describe('useCreatorSave network blocked (86e3jwurv)', () => {
  beforeEach(() => {
    libraryMocks.saveToLibrary.mockReset();
  });

  it('sets saveSyncBlocked when saveToLibrary rejects with a network TypeError', async () => {
    libraryMocks.saveToLibrary.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () =>
        useCreatorSave({
          type: 'powers',
          getPayload: () => ({ name: 'Bolt', data: {} }),
          editingId: null,
          requirePublishConfirm: false,
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.handleSave();
    });

    await waitFor(() => {
      expect(result.current.saveSyncBlocked).toBe(true);
    });
  });
});
