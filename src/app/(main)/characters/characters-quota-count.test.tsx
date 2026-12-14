// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CharactersPage from './page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/ui')>();
  return {
    ...actual,
    useToast: () => ({ showToast: vi.fn() }),
  };
});

vi.mock('@/components/character', () => ({
  CharacterCard: () => null,
  AddCharacterCard: () => null,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: { uid: 'user-1' }, initialized: true }),
  useCharacters: () => ({
    data: [{ id: 'char-1', name: 'Hero' }],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
  useDeleteCharacter: () => ({ mutateAsync: vi.fn() }),
  useDuplicateCharacter: () => ({ mutate: vi.fn() }),
}));

vi.mock('./use-character-quota', () => ({
  useCharacterQuota: vi.fn(),
  CharacterQuotaAlert: () => null,
  CharacterQuotaLink: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { useCharacterQuota } from './use-character-quota';

const mockUseCharacterQuota = vi.mocked(useCharacterQuota);

describe('Characters page quota count', () => {
  it('shows the account count and cap under the title', () => {
    mockUseCharacterQuota.mockReturnValue({
      atQuota: false,
      message: null,
      currentCount: 2,
      maxAllowed: 6,
    });

    render(<CharactersPage />);
    expect(screen.getByText('2 / 6')).toBeTruthy();
  });

  it('shows Unlimited when the stored cap uses the sentinel', () => {
    mockUseCharacterQuota.mockReturnValue({
      atQuota: false,
      message: null,
      currentCount: 2,
      maxAllowed: 9999,
    });

    render(<CharactersPage />);
    expect(screen.getByText('2 / Unlimited')).toBeTruthy();
  });

  it('hides the count when no cap is on the profile', () => {
    mockUseCharacterQuota.mockReturnValue({
      atQuota: false,
      message: null,
      currentCount: 2,
      maxAllowed: null,
    });

    render(<CharactersPage />);
    expect(screen.queryByText(/2 \//)).toBeNull();
  });
});
