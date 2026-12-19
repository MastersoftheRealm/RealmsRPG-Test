// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui';
import CampaignsPage from './page';
import { createCampaignAction } from './actions';

const push = vi.fn();
let search = 'tab=join';
let characters: Array<{
  id: string;
  name: string;
  level: number;
}> = [];

vi.mock('next/navigation', () => ({
  usePathname: () => '/campaigns',
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ push, replace: vi.fn() }),
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: { uid: 'user-1' }, loading: false }),
  useCampaigns: () => ({ data: [], isLoading: false, error: null, refetch: vi.fn() }),
  useCharacters: () => ({ data: characters, isLoading: false }),
  useInvalidateCampaigns: () => () => undefined,
  useIsClient: () => true,
}));

vi.mock('./actions', () => ({
  createCampaignAction: vi.fn(),
  joinCampaignAction: vi.fn(),
}));

describe('CampaignsPage invite link wiring (1dfe8wf68ep)', () => {
  beforeEach(() => {
    push.mockReset();
    search = 'tab=join';
    characters = [];
    vi.mocked(createCampaignAction).mockReset();
  });

  it('prefills Join Campaign invite code from the URL code param', async () => {
    search = 'tab=join&code=ab-cd2345';
    characters = [{ id: 'c1', name: 'Aria', level: 1 }];
    render(
      <ToastProvider>
        <CampaignsPage />
      </ToastProvider>,
    );

    const input = await screen.findByPlaceholderText('Enter 8-character code');
    expect((input as HTMLInputElement).value).toBe('ABCD2345');
  });

  it('preserves invite code in Create Character returnTo when the join tab has no characters', async () => {
    search = 'tab=join&code=ABCD2345';
    characters = [];
    render(
      <ToastProvider>
        <CampaignsPage />
      </ToastProvider>,
    );

    await userEvent.click(await screen.findByRole('button', { name: /create character/i }));
    expect(push).toHaveBeenCalledWith(
      '/characters/new?returnTo=' + encodeURIComponent('/campaigns?tab=join&code=ABCD2345'),
    );
  });

  it('shows and copies the create-success invite link from window.location.origin', async () => {
    search = 'tab=create';
    vi.mocked(createCampaignAction).mockResolvedValue({
      success: true,
      inviteCode: 'ABCD2345',
      campaignId: 'camp-1',
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(
      <ToastProvider>
        <CampaignsPage />
      </ToastProvider>,
    );
    await userEvent.type(screen.getByPlaceholderText('e.g. The Metal Heart'), 'Iron Keep');
    await userEvent.click(screen.getByRole('button', { name: /create campaign/i }));

    const expected = `${window.location.origin}/campaigns?tab=join&code=ABCD2345`;
    expect(await screen.findByText(expected)).toBeTruthy();

    const copyButtons = screen.getAllByRole('button', { name: /^copy$/i });
    await userEvent.click(copyButtons[copyButtons.length - 1]!);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expected);
    });
  });
});
