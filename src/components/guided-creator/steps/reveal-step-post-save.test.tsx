// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui';
import * as onboarding from '@/components/onboarding';
import { RevealStep } from './reveal-step';
import { persistFinishedCharacter } from '@/services/persist-finished-character';

const push = vi.fn();
let search = '';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search),
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: { uid: 'user-1' } }),
  useMergedSpecies: () => ({ data: [] }),
  useCodexSkills: () => ({ data: [] }),
  useCodexFeats: () => ({ data: [] }),
  useGameRules: () => ({
    rules: {
      PROGRESSION_PLAYER: { baseHealth: 12, baseEnergy: 12 },
    },
  }),
  useOfficialLibrary: () => ({ data: [] }),
  useEquipment: () => ({ data: [] }),
  useUserItems: () => ({ data: [] }),
  useUserPowers: () => ({ data: [] }),
  useUserTechniques: () => ({ data: [] }),
  usePowerParts: () => ({ data: [] }),
  useTechniqueParts: () => ({ data: [] }),
  useItemProperties: () => ({ data: [] }),
  invalidateCharacterLists: vi.fn(),
}));

vi.mock('../use-guided-path-data', () => ({
  useGuidedPathData: () => ({ archetype: null, pathData: null }),
}));

vi.mock('@/lib/guided-creator/reveal-blockers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/guided-creator/reveal-blockers')>();
  return {
    ...actual,
    listGuidedRevealBlockers: () => [],
  };
});

vi.mock('@/lib/guided-creator/build-character', () => ({
  buildGuidedCharacterPayload: () => ({ name: 'Aria' }),
}));

vi.mock('@/lib/data-enrichment', () => ({
  cleanForSave: (payload: unknown) => payload,
}));

vi.mock('@/services/persist-finished-character', () => ({
  persistFinishedCharacter: vi.fn(),
}));

vi.mock('../guided-portrait-upload', () => ({
  GuidedPortraitUpload: () => null,
}));
vi.mock('../guided-reveal-summary', () => ({
  GuidedRevealSummary: () => null,
}));
vi.mock('../guided-health-energy-section', () => ({
  GuidedHealthEnergySection: () => null,
}));

function renderReveal() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RevealStep />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('RevealStep post-save routing (1dfe8wf68ep)', () => {
  beforeEach(() => {
    push.mockReset();
    search = '';
    vi.mocked(persistFinishedCharacter).mockResolvedValue({ id: 'char-saved', mode: 'account' });
  });

  it('keeps the remaining onboarding exports after dropping the first-save popup', () => {
    expect(Object.keys(onboarding).sort()).toEqual([
      'LevelUpGuideCard',
      'SheetTour',
      'SheetTourOfferModal',
    ]);
  });

  it('routes first save to the sheet with offerTour when returnTo is absent', async () => {
    renderReveal();
    await userEvent.click(screen.getByRole('button', { name: /create character/i }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/characters/char-saved?offerTour=1');
    });
    expect(screen.queryByText("You're ready to play!")).toBeNull();
  });

  it('honors returnTo after save instead of opening the sheet', async () => {
    search = `returnTo=${encodeURIComponent('/campaigns?tab=join&code=ABCD2345')}`;
    renderReveal();
    await userEvent.click(screen.getByRole('button', { name: /create character/i }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/campaigns?tab=join&code=ABCD2345');
    });
    expect(push).not.toHaveBeenCalledWith('/characters/char-saved?offerTour=1');
  });
});
