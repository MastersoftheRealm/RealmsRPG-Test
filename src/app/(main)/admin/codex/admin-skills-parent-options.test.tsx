/** @vitest-environment happy-dom */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { Skill } from '@/hooks';
import { AdminSkillsTab } from './AdminSkillsTab';

const mockSkills = [
  { id: '1', name: 'Athletics', ability: 'strength', description: '' },
  { id: '19', name: 'Harvest', ability: 'acuity', description: '', base_skill_id: 0 },
] as Skill[];

vi.mock('@/hooks', async () => {
  const actual = await vi.importActual<typeof import('@/hooks')>('@/hooks');
  return {
    ...actual,
    useCodexSkills: () => ({
      data: mockSkills,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    }),
    usePathListFilter: () => ({
      selectedPathIds: [],
      setSelectedPathIds: vi.fn(),
      pathIndex: { options: [] },
      pathRecommendedIds: null,
      pathFilterActive: false,
    }),
  };
});

vi.mock('./use-admin-codex-entity', () => ({
  useAdminCodexEntity: () => ({
    modalOpen: true,
    editing: mockSkills[1],
    saving: false,
    copySourceName: null,
    openAdd: vi.fn(),
    openDuplicate: vi.fn(),
    openEdit: vi.fn(),
    closeModal: vi.fn(),
    save: vi.fn(),
    askDelete: vi.fn(),
    deleteModals: null,
  }),
}));

vi.mock('./admin-codex-unsaved-leave-guard', () => ({
  useCodexEditorDraftDirty: () => false,
  useCodexEditorLeaveGuard: () => ({ prompt: null }),
}));

vi.mock('./admin-codex-source-field', () => ({
  AdminCodexSourceField: () => null,
}));

describe('AdminSkillsTab parent dropdown options', () => {
  it('omits a parent-0 skill from the parent dropdown and keeps Any', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AdminSkillsTab />
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('option', { name: 'Harvest' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Any base skill (id 0)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Athletics' })).toBeTruthy();
  });
});