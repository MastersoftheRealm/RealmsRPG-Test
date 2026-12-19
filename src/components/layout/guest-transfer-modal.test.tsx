// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  GUEST_KEEP_ON_DEVICE_BUTTON,
  GUEST_TRANSFER_BUTTON,
  GUEST_TRANSFER_DEPENDENCY_HINT,
  GUEST_TRANSFER_ITEM_FAILURE,
  GUEST_TRANSFER_RETRY_BUTTON,
  GUEST_TRANSFER_SHARED_DEVICE_HELPER,
} from '@/lib/guest-local/copy';
import { formatRoleQuotaExceededMessage } from '@/lib/role-quota-messages';
import { GuestTransferModal } from './guest-transfer-modal';

const items = [
  { id: 'local-char', kind: 'character' as const, name: 'Aerin' },
  { id: 'local-power', kind: 'powers' as const, name: 'Guest Bolt' },
];

function renderModal(overrides: Partial<React.ComponentProps<typeof GuestTransferModal>> = {}) {
  const props = {
    isOpen: true,
    items,
    selectedIds: new Set<string>(),
    results: {},
    dependencyHints: new Set<string>(),
    onToggle: vi.fn(),
    onTransfer: vi.fn(),
    onKeep: vi.fn(),
    onRetry: vi.fn(),
    ...overrides,
  };
  render(<GuestTransferModal {...props} />);
  return props;
}

describe('GuestTransferModal (1dfe8wf68eq)', () => {
  it('renders the default opt-in list with approved helper copy', () => {
    renderModal();
    expect(screen.getByText(GUEST_TRANSFER_SHARED_DEVICE_HELPER)).toBeTruthy();
    expect(screen.getByText('Aerin')).toBeTruthy();
    expect(screen.getByText('Guest Bolt')).toBeTruthy();
    expect(screen.getAllByText('Saved locally').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: GUEST_TRANSFER_BUTTON })).toBeTruthy();
    expect(screen.getByRole('button', { name: GUEST_KEEP_ON_DEVICE_BUTTON })).toBeTruthy();
    expect((screen.getByLabelText('Aerin') as HTMLInputElement).checked).toBe(false);
  });

  it('shows the dependency hint when a referenced local design is unticked', () => {
    renderModal({
      selectedIds: new Set(['local-char']),
      dependencyHints: new Set(['local-char']),
    });
    expect(screen.getByText(GUEST_TRANSFER_DEPENDENCY_HINT)).toBeTruthy();
  });

  it('shows the failure line and Retry on a failed row', async () => {
    const user = userEvent.setup();
    const props = renderModal({
      results: {
        'local-char': { id: 'local-char', ok: false, error: GUEST_TRANSFER_ITEM_FAILURE },
      },
    });
    expect(screen.getByText(GUEST_TRANSFER_ITEM_FAILURE)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: GUEST_TRANSFER_RETRY_BUTTON }));
    expect(props.onRetry).toHaveBeenCalledWith('local-char');
  });

  it('shows the quota sentence on a 403 row', () => {
    const quotaMessage = formatRoleQuotaExceededMessage({
      role: 'new_player',
      resource: 'characters',
      currentCount: 3,
      maxAllowed: 3,
    });
    renderModal({
      results: {
        'local-char': {
          id: 'local-char',
          ok: false,
          error: GUEST_TRANSFER_ITEM_FAILURE,
          quotaMessage,
        },
      },
    });
    expect(screen.getByText(GUEST_TRANSFER_ITEM_FAILURE)).toBeTruthy();
    expect(screen.getByText(quotaMessage)).toBeTruthy();
    expect(screen.getByRole('button', { name: GUEST_TRANSFER_RETRY_BUTTON })).toBeTruthy();
  });
});
