/** @vitest-environment happy-dom */
import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { empoweredLibraryRecordToFormState } from './empowered-technique-bootstrap';
import { useEmpoweredTechniqueCreatorWorkspace } from './use-empowered-technique-creator-workspace';

const saveMocks = vi.hoisted(() => ({
  saveToLibrary: vi.fn(async (_type: string, data: unknown) => {
    void data;
    return 'saved-1';
  }),
  findLibraryItemsByName: vi.fn(async () => [] as Array<{ id: string }>),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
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
  saveToLibrary: saveMocks.saveToLibrary,
  saveToOfficialLibrary: vi.fn(),
  findLibraryItemsByName: saveMocks.findLibraryItemsByName,
  findOfficialLibraryItemByName: vi.fn(),
}));

function part(partial: Partial<PowerPart> & Pick<PowerPart, 'id' | 'name'>): PowerPart {
  return {
    description: partial.name,
    category: 'Test',
    mechanic: false,
    base_en: 0,
    base_tp: 0,
    percentage: false,
    duration: false,
    ...partial,
  };
}

const powerParts = [part({ id: '1', name: 'Spark', base_en: 4, base_tp: 1 })];
const techniqueParts: TechniquePart[] = [];

function wrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('empowered creator save keeps the loaded weapon', () => {
  beforeEach(() => {
    saveMocks.saveToLibrary.mockClear();
    saveMocks.findLibraryItemsByName.mockClear();
  });

  it('writes addWeapon from the loaded form into the save payload', async () => {
    const loaded = empoweredLibraryRecordToFormState(
      {
        id: 'row-1',
        name: 'Saved Spear',
        empoweredTechnique: true,
        actionType: 'basic',
        weapon: { id: 'w1', name: 'Spear' },
        power: { parts: [], damage: [] },
        technique: { parts: [] },
      },
      powerParts,
      techniqueParts,
    );
    expect(loaded?.addWeapon).toEqual({ id: 'w1', name: 'Spear' });
    if (!loaded) return;

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () =>
        useEmpoweredTechniqueCreatorWorkspace({
          initialFormState: loaded,
          editId: null,
          editReplacesDraft: false,
          powerParts,
          techniqueParts,
        }),
      { wrapper: wrapper(queryClient) },
    );

    await act(async () => {
      await result.current.save.handleSave();
    });

    expect(saveMocks.saveToLibrary).toHaveBeenCalledTimes(1);
    const payload = saveMocks.saveToLibrary.mock.calls[0]?.[1] as
      | {
          power?: { addWeapon?: { id: string; name: string } };
        }
      | undefined;
    expect(payload?.power?.addWeapon).toEqual({ id: 'w1', name: 'Spear' });
  });
});
