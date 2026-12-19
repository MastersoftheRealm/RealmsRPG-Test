'use client';

import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { StorageLocationBadge } from '@/components/patterns';
import {
  GUEST_KEEP_ON_DEVICE_BUTTON,
  GUEST_TRANSFER_BUTTON,
  GUEST_TRANSFER_DEPENDENCY_HINT,
  GUEST_TRANSFER_ITEM_FAILURE,
  GUEST_TRANSFER_RETRY_BUTTON,
  GUEST_TRANSFER_SHARED_DEVICE_HELPER,
} from '@/lib/guest-local/copy';
import type { GuestTransferItem, GuestTransferItemResult } from '@/lib/guest-transfer';

export interface GuestTransferModalProps {
  isOpen: boolean;
  items: GuestTransferItem[];
  selectedIds: ReadonlySet<string>;
  results: Record<string, GuestTransferItemResult>;
  dependencyHints: ReadonlySet<string>;
  transferring?: boolean | undefined;
  onToggle: (id: string, checked: boolean) => void;
  onTransfer: () => void;
  onKeep: () => void;
  onRetry: (id: string) => void;
}

export function GuestTransferModal({
  isOpen,
  items,
  selectedIds,
  results,
  dependencyHints,
  transferring = false,
  onToggle,
  onTransfer,
  onKeep,
  onRetry,
}: GuestTransferModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onKeep}
      titleA11y={GUEST_TRANSFER_BUTTON}
      description={GUEST_TRANSFER_SHARED_DEVICE_HELPER}
      size="lg"
      fullScreenOnMobile
      flexLayout
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onKeep}>
            {GUEST_KEEP_ON_DEVICE_BUTTON}
          </Button>
          <Button type="button" onClick={onTransfer} disabled={transferring}>
            {GUEST_TRANSFER_BUTTON}
          </Button>
        </div>
      }
    >
      <ul className="space-y-3">
        {items.map((item) => {
          const result = results[item.id];
          const failed = result && !result.ok;
          return (
            <li key={item.id} className="rounded-lg border border-border-light p-3">
              <div className="flex items-start gap-3">
                <Checkbox
                  checked={selectedIds.has(item.id)}
                  onChange={(event) => onToggle(item.id, event.target.checked)}
                  aria-label={item.name}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-text-primary">{item.name}</span>
                    <StorageLocationBadge location="device" />
                  </div>
                  {item.kind === 'character' && dependencyHints.has(item.id) ? (
                    <p className="mt-1 text-sm text-text-secondary">
                      {GUEST_TRANSFER_DEPENDENCY_HINT}
                    </p>
                  ) : null}
                  {failed ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <p className="text-sm text-danger-fg">{GUEST_TRANSFER_ITEM_FAILURE}</p>
                      {result.quotaMessage ? (
                        <p className="text-sm text-text-secondary">{result.quotaMessage}</p>
                      ) : null}
                      <Button type="button" variant="secondary" onClick={() => onRetry(item.id)}>
                        {GUEST_TRANSFER_RETRY_BUTTON}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
