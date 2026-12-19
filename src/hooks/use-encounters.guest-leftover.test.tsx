/** @vitest-environment happy-dom */
import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEncounters } from './use-encounters';
import {
  installGuestLocalMemoryBackend,
  uninstallGuestLocalMemoryBackend,
} from '@/test-helpers/guest-local-memory';
import { createGuestEncounterRecord } from '@/lib/guest-local';
import type { Encounter } from '@/types/encounter';

const getEncounters = vi.hoisted(() => vi.fn());

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, initialized: true }),
}));

vi.mock('@/services/encounter-service', () => ({
  getEncounters: (...args: unknown[]) => getEncounters(...args),
  getEncounter: vi.fn(),
  createEncounter: vi.fn(),
  persistEncounterSave: vi.fn(),
  deleteEncounter: vi.fn(),
}));

describe('useEncounters signed-in leftover local- rows', () => {
  beforeEach(() => {
    installGuestLocalMemoryBackend();
    getEncounters.mockReset();
    getEncounters.mockResolvedValue([
      { id: 'cloud-1', name: 'Cloud fight', type: 'combat', status: 'preparing' },
    ]);
  });

  afterEach(() => {
    uninstallGuestLocalMemoryBackend();
  });

  it('lists leftover local- encounters before cloud rows when signed in', async () => {
    const localId = await createGuestEncounterRecord({
      name: 'Leftover fight',
      type: 'combat',
      status: 'preparing',
      combatants: [],
      round: 0,
      currentTurnIndex: 0,
      isActive: false,
      applySurprise: false,
    } as Omit<Encounter, 'id' | 'createdAt' | 'updatedAt'>);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useEncounters(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((row) => row.id)).toEqual([localId, 'cloud-1']);
  });
});
