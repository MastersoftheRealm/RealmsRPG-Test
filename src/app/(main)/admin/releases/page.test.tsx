/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminReleasesPage from './page';

vi.mock('./actions', () => ({
  loadRulesReleaseWorkspace: vi.fn(async () => ({
    success: true,
    workspace: {
      active_version: 'soc-v1',
      open_draft_version: 'soc-v2',
      selected_version: 'soc-v2',
      releases: [
        {
          version: 'soc-v2',
          status: 'draft',
          review_state: 'preparing',
          change_count: 1,
        },
      ],
      changes: [
        {
          table_name: 'codex_parts',
          row_key: '901',
          op: 'update',
          revision: 1,
        },
      ],
      events: [{ id: 1, event: 'created', actor: 'admin-1' }],
    },
  })),
  createRulesRelease: vi.fn(),
  dropRulesReleaseChange: vi.fn(),
  publishRulesRelease: vi.fn(),
  transitionRulesRelease: vi.fn(),
  withdrawRulesRelease: vi.fn(),
}));

describe('Admin Releases page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the operational release flow after loading the workspace', async () => {
    render(<AdminReleasesPage />);

    expect(await screen.findByRole('heading', { name: 'Releases' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start draft' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Release' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeTruthy();
    expect(screen.getByText('Staged changes')).toBeTruthy();
    expect(screen.getByText('Audit trail')).toBeTruthy();
    expect(screen.getByText(/codex_parts/)).toBeTruthy();
  });
});
