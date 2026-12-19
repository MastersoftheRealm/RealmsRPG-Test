/** @vitest-environment happy-dom */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCreatorSave } from './use-creator-save';
import {
  installGuestLocalMemoryBackend,
  uninstallGuestLocalMemoryBackend,
} from '@/test-helpers/guest-local-memory';
import { guestLocal, guestLocalGet } from '@/lib/guest-local';
import { GUEST_LOCAL_SAVE_TOAST } from '@/lib/guest-local/copy';

const showToast = vi.hoisted(() => vi.fn());
const saveToLibrary = vi.hoisted(() => vi.fn());

vi.mock('@/components/ui', () => ({
  useToast: () => ({ showToast }),
}));

vi.mock('@/hooks/use-admin', () => ({
  useAdmin: () => ({ isAdmin: false }),
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: () => ({ user: null }),
}));

vi.mock('@/services/library-service', () => ({
  saveToLibrary: (...args: unknown[]) => saveToLibrary(...args),
  saveToOfficialLibrary: vi.fn(),
  findLibraryItemsByName: vi.fn(async () => []),
  findOfficialLibraryItemByName: vi.fn(),
}));

describe('useCreatorSave guest local designs', () => {
  beforeEach(() => {
    installGuestLocalMemoryBackend();
    showToast.mockReset();
    saveToLibrary.mockReset();
  });

  afterEach(() => {
    uninstallGuestLocalMemoryBackend();
  });

  it('saves a guest power on this device and reloads it by the same local- id', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () =>
        useCreatorSave({
          type: 'powers',
          getPayload: () => ({ name: 'Guest Bolt', data: { description: 'zap' } }),
          requirePublishConfirm: false,
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.handleSave();
    });

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(GUEST_LOCAL_SAVE_TOAST, 'success');
    });
    expect(saveToLibrary).not.toHaveBeenCalled();

    const rows = await guestLocal.list('powers');
    expect(rows).toHaveLength(1);
    const id = rows[0]!.id;
    expect(id.startsWith('local-')).toBe(true);
    expect((await guestLocalGet<{ name: string }>('powers', id))?.name).toBe('Guest Bolt');
  });
});
