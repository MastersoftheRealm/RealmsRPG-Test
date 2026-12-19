// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CampaignInviteSection } from './campaign-invite-section';

describe('CampaignInviteSection invite link (1dfe8wf68ep)', () => {
  it('shows a copyable invite link built from window.location.origin', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(
      <CampaignInviteSection
        inviteCode="ABCD2345"
        isCampaignFull={false}
        copied={false}
        onCopy={() => undefined}
      />,
    );

    const expected = `${window.location.origin}/campaigns?tab=join&code=ABCD2345`;
    expect(await screen.findByText(expected)).toBeTruthy();

    const copyButtons = screen.getAllByRole('button', { name: /^copy$/i });
    expect(copyButtons.length).toBeGreaterThanOrEqual(2);
    await userEvent.click(copyButtons[1]!);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expected);
    });
    expect(screen.getAllByText('Copied!').length).toBeGreaterThan(0);
  });
});
