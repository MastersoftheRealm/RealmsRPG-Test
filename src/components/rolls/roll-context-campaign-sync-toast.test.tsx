// @vitest-environment happy-dom

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { AUTH_RATE_LIMIT_MESSAGE } from '@/lib/auth-errors';
import { ApiError } from '@/lib/api-client';
import { RollProvider, useRolls, type RollEntry } from './roll-context';

const showToast = vi.hoisted(() => vi.fn());
const addCampaignRoll = vi.hoisted(() => vi.fn());

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/ui')>();
  return {
    ...actual,
    useToast: () => ({ showToast }),
  };
});

vi.mock('@/services/campaign-roll-service', () => ({
  addCampaignRoll,
}));

const sampleRoll: RollEntry = {
  id: 'roll-1',
  type: 'skill',
  title: 'Stealth',
  outcomeKind: 'd20-check',
  dice: [{ type: 'd20', value: 12, isMax: false, isMin: false }],
  modifier: 3,
  total: 15,
  isCrit: false,
  isCritFail: false,
  timestamp: new Date('2026-01-01T12:00:00Z'),
};

function CampaignRollTrigger() {
  const { addRoll } = useRolls();
  return (
    <button type="button" onClick={() => addRoll(sampleRoll)}>
      Trigger roll
    </button>
  );
}

function renderWithCampaign() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RollProvider
        canRoll
        campaignContext={{
          campaignId: 'camp-1',
          characterId: 'char-1',
          characterName: 'Test PC',
        }}
      >
        <CampaignRollTrigger />
      </RollProvider>
    </QueryClientProvider>,
  );
}

describe('campaign roll sync toasts (86e3jwawc)', () => {
  it('warns on 429 and surfaces other errors when campaign sync fails', async () => {
    addCampaignRoll.mockRejectedValueOnce(new ApiError('Too many', 429));
    renderWithCampaign();
    fireEvent.click(screen.getByRole('button', { name: 'Trigger roll' }));

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(AUTH_RATE_LIMIT_MESSAGE, 'warning');
    });

    showToast.mockClear();
    addCampaignRoll.mockRejectedValueOnce(new Error('Network down'));
    fireEvent.click(screen.getByRole('button', { name: 'Trigger roll' }));

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Network down', 'error');
    });
  });
});
