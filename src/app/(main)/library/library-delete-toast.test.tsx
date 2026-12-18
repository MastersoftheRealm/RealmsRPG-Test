/** @vitest-environment happy-dom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LibraryPage from './page';

const toastSpy = vi.hoisted(() => vi.fn());
const deletePowerMutate = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: { id: 'u1' }, initialized: true }),
  useUserLibraryCounts: () => ({ data: undefined }),
  useOfficialLibraryCounts: () => ({ data: undefined }),
  useDeletePower: () => ({ mutateAsync: deletePowerMutate, isPending: false }),
  useDeleteTechnique: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteEmpoweredTechnique: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteItem: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteCreature: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteEnhancedItem: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/hooks/use-profile', () => ({
  useAccountProfile: () => ({ profile: undefined }),
}));

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/ui')>();
  return {
    ...actual,
    useToast: () => ({ showToast: toastSpy }),
  };
});

vi.mock('./LibraryPowersTab', () => ({
  LibraryPowersTab: ({ onDelete }: { onDelete: (item: { id: string; name: string }) => void }) => (
    <button type="button" onClick={() => onDelete({ id: 'p1', name: 'Bolt' })}>
      Delete power row
    </button>
  ),
}));

vi.mock('./LibraryTechniquesTab', () => ({ LibraryTechniquesTab: () => null }));
vi.mock('./LibraryItemsTab', () => ({ LibraryItemsTab: () => null }));
vi.mock('./LibraryCreaturesTab', () => ({ LibraryCreaturesTab: () => null }));
vi.mock('./LibraryEnhancedTab', () => ({ LibraryEnhancedTab: () => null }));
vi.mock('./LibraryPublicContent', () => ({ LibraryPublicContent: () => null }));

describe('Library delete toast (86e3jwuru)', () => {
  it('shows success toast with the deleted item name after confirm', async () => {
    render(<LibraryPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Delete power row' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(deletePowerMutate).toHaveBeenCalledWith('p1');
      expect(toastSpy).toHaveBeenCalledWith('Deleted "Bolt"', 'success');
    });
  });
});
