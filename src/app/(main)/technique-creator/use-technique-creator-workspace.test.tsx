/** @vitest-environment happy-dom */
import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TechniquePart } from '@/hooks/codex-types';
import { creatorSessionCacheKey } from '@/lib/game/creator-cache';
import {
  TECHNIQUE_CREATOR_CACHE_KEY,
  type TechniqueLibraryRecord,
} from './technique-creator-bootstrap';
import { useTechniqueCreatorWorkspace } from './use-technique-creator-workspace';

const routerReplace = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: routerReplace }),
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
  saveToLibrary: vi.fn(async () => 'saved-1'),
  saveToOfficialLibrary: vi.fn(),
  findLibraryItemsByName: vi.fn(async () => []),
  findOfficialLibraryItemByName: vi.fn(),
}));

const techniqueParts: TechniquePart[] = [];
const sessionKey = creatorSessionCacheKey(TECHNIQUE_CREATOR_CACHE_KEY, null, false);

const emptyForm = {
  name: '',
  description: '',
  selectedParts: [],
  actionType: 'basic' as const,
  isReaction: false,
  damage: { amount: 0, size: 6, type: 'none' as const },
  attackMode: 'unarmed' as const,
  imageId: null,
  imageUrl: null,
  targetedDefenses: [] as string[],
};

function wrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('technique creator confirmed reset', () => {
  beforeEach(() => {
    routerReplace.mockClear();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('forgets the loaded row, clears save message and draft cache, and clears unsaved dirty', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () =>
        useTechniqueCreatorWorkspace({
          initialFormState: emptyForm,
          editTechniqueId: null,
          editReplacesDraft: false,
          techniqueParts,
        }),
      { wrapper: wrapper(queryClient) },
    );

    const loaded = {
      id: 'row-1',
      name: 'Loaded Technique',
      description: 'Desc',
      parts: [],
    } as unknown as TechniqueLibraryRecord;

    await act(async () => {
      result.current.handleLoadTechnique(loaded);
    });

    expect(result.current.save.canSaveAsCopy).toBe(true);
    expect(result.current.save.saveMessage?.type).toBe('success');

    await act(async () => {
      result.current.setName('Changed Technique');
    });
    expect(result.current.unsavedDirty).toBe(true);

    sessionStorage.setItem(
      sessionKey,
      JSON.stringify({ name: 'Cached', timestamp: Date.now(), selectedParts: [] }),
    );
    localStorage.setItem(
      TECHNIQUE_CREATOR_CACHE_KEY,
      JSON.stringify({ name: 'Cached', timestamp: Date.now(), selectedParts: [] }),
    );

    await act(async () => {
      result.current.handleReset();
    });
    expect(result.current.showResetConfirm).toBe(true);

    await act(async () => {
      result.current.confirmReset();
    });

    expect(result.current.showResetConfirm).toBe(false);
    expect(result.current.save.canSaveAsCopy).toBe(false);
    expect(result.current.save.saveMessage).toBeNull();
    expect(localStorage.getItem(TECHNIQUE_CREATOR_CACHE_KEY)).toBeNull();
    expect(result.current.unsavedDirty).toBe(false);
    expect(result.current.name).toBe('');
    expect(result.current.description).toBe('');

    const sessionDraft = sessionStorage.getItem(sessionKey);
    expect(sessionDraft).not.toContain('Cached');
    expect(sessionDraft).not.toContain('Changed Technique');
    const parsed = JSON.parse(sessionDraft ?? '{}') as { name?: string };
    expect(parsed.name).toBe('');
  });
});
