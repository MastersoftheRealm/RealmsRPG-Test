import { describe, expect, it } from 'vitest';
import {
  buildCampaignInviteJoinPath,
  buildCampaignInviteJoinUrl,
  sanitizeInviteCodeField,
} from './campaign-invite';

describe('campaign invite helpers (1dfe8wf68ep)', () => {
  it('sanitizes join-tab invite codes the same way as the input filter', () => {
    expect(sanitizeInviteCodeField('ab-cd 2345')).toBe('ABCD2345');
    expect(sanitizeInviteCodeField('io01!!!!ABCD2345ZZ')).toBe('ABCD2345');
  });

  it('builds the join path and absolute invite URL from origin + code', () => {
    expect(buildCampaignInviteJoinPath('ABCD2345')).toBe('/campaigns?tab=join&code=ABCD2345');
    expect(buildCampaignInviteJoinUrl('https://realmsrpg.com', 'ABCD2345')).toBe(
      'https://realmsrpg.com/campaigns?tab=join&code=ABCD2345',
    );
  });
});
