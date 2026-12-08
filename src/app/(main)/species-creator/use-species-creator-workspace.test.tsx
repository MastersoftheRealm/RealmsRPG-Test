/** @vitest-environment happy-dom */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Skill, Trait } from '@/hooks';
import { SPECIES_CREATOR_CACHE_KEY, initialSpeciesFormState } from './species-creator-bootstrap';
import { useSpeciesCreatorWorkspace } from './use-species-creator-workspace';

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

const skills = [
  { id: '1', name: 'Athletics', description: '', ability: 'strength' },
  { id: '2', name: 'Stealth', description: '', ability: 'dexterity' },
] as unknown as Skill[];

const traits: Trait[] = [];

function wrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('species creator confirmed reset', () => {
  beforeEach(() => {
    routerReplace.mockClear();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('forgets the loaded row, clears save message and draft cache, and clears unsaved dirty', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () =>
        useSpeciesCreatorWorkspace({
          traits,
          skills,
          skillsLoading: false,
          traitsLoading: false,
          closeLoadModal: vi.fn(),
          editSpeciesId: null,
          rawItems: [],
          libraryLoading: false,
        }),
      { wrapper: wrapper(queryClient) },
    );

    await waitFor(() => {
      expect(result.current.form).toBeDefined();
    });

    await act(async () => {
      result.current.loadSpeciesIntoForm({
        id: 'row-1',
        name: 'Loaded Species',
        description: 'Desc',
        type: 'Beast',
        sizes: ['Medium'],
        skills: ['1', '2'],
        ave_height: 100,
        ave_weight: 50,
        adulthood_lifespan: [10, 80],
      });
    });

    expect(result.current.save.canSaveAsCopy).toBe(true);
    expect(result.current.save.saveMessage?.type).toBe('success');

    await act(async () => {
      result.current.setForm({ ...result.current.form, name: 'Changed Species' });
    });
    expect(result.current.unsavedDirty).toBe(true);

    localStorage.setItem(
      SPECIES_CREATOR_CACHE_KEY,
      JSON.stringify({ form: { name: 'Cached' }, timestamp: Date.now() }),
    );

    await act(async () => {
      result.current.handleReset();
    });

    expect(result.current.save.canSaveAsCopy).toBe(false);
    expect(result.current.save.saveMessage).toBeNull();
    expect(result.current.unsavedDirty).toBe(false);
    expect(result.current.form).toEqual(initialSpeciesFormState);

    const storedDraft = localStorage.getItem(SPECIES_CREATOR_CACHE_KEY);
    expect(storedDraft).not.toContain('Cached');
    expect(storedDraft).not.toContain('Changed Species');
    const parsed = JSON.parse(storedDraft ?? '{}') as { form?: { name?: string } };
    expect(parsed.form?.name).toBe('');
  });
});

describe('species creator base skill options', () => {
  beforeEach(() => {
    routerReplace.mockClear();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('omits a parent-0 skill from base-skill options and keeps Any', async () => {
    const skillsWithHarvest = [
      ...skills,
      {
        id: '19',
        name: 'Harvest',
        description: '',
        ability: 'wisdom',
        base_skill_id: 0,
      },
    ] as unknown as Skill[];

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () =>
        useSpeciesCreatorWorkspace({
          traits,
          skills: skillsWithHarvest,
          skillsLoading: false,
          traitsLoading: false,
          closeLoadModal: vi.fn(),
          editSpeciesId: null,
          rawItems: [],
          libraryLoading: false,
        }),
      { wrapper: wrapper(queryClient) },
    );

    await waitFor(() => {
      expect(result.current.skillOptions.length).toBeGreaterThan(0);
    });

    const values = result.current.skillOptions.map((opt) => opt.value);
    expect(values).not.toContain('19');
    expect(values).toContain('0');
    expect(result.current.skillOptions.find((opt) => opt.label === 'Any')?.value).toBe('0');
  });
});
