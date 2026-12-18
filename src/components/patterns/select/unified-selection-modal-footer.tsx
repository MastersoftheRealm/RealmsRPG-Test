'use client';

import type { ReactNode } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { SelectableItem } from './unified-selection-modal-types';

interface UnifiedSelectionModalFooterProps {
  selectedItems: SelectableItem[];
  selectedCount: number;
  itemLabel: string;
  maxSelections?: number | undefined;
  footerExtra?: ((selectedItems: SelectableItem[]) => ReactNode) | undefined;
  onRequestClose: () => void;
  onConfirm: () => void;
  isConfirmDisabled: boolean;
  /** Visible limit text the disabled Add button describes. */
  confirmDescribedBy?: string | undefined;
  confirmLabel: string;
  primaryActions?: ReactNode | ((selectedItems: SelectableItem[]) => ReactNode) | undefined;
  wrapFooterActions?: boolean | undefined;
  /** Hairline above the actions. Shown only when the list can scroll and is not at the bottom. */
  showDivider?: boolean | undefined;
}

export function UnifiedSelectionModalFooter({
  selectedItems,
  selectedCount,
  itemLabel,
  maxSelections,
  footerExtra,
  onRequestClose,
  onConfirm,
  isConfirmDisabled,
  confirmDescribedBy,
  confirmLabel,
  primaryActions,
  wrapFooterActions = false,
  showDivider = false,
}: UnifiedSelectionModalFooterProps) {
  const countLabel = `${selectedCount} ${itemLabel}${selectedCount !== 1 ? 's' : ''} selected${
    maxSelections !== undefined && maxSelections !== 1 ? ` (max ${maxSelections})` : ''
  }`;

  return (
    <div
      className={cn(
        'flex flex-col gap-2 bg-surface px-4 pt-3 pb-3 md:px-6 md:pt-4 md:pb-4',
        showDivider && 'border-t border-border-light',
      )}
      data-scroll-divider={showDivider ? 'visible' : 'hidden'}
    >
      {footerExtra?.(selectedItems)}
      <div
        className={cn(
          'flex gap-2',
          wrapFooterActions ? 'flex-col' : 'items-center justify-between',
        )}
      >
        <span
          className={cn(
            'min-w-0 truncate text-sm text-text-muted',
            !wrapFooterActions && 'max-sm:sr-only',
          )}
          title={countLabel}
        >
          {countLabel}
        </span>
        <div
          className={cn(
            'flex min-w-0 gap-2',
            wrapFooterActions
              ? 'w-full max-w-full flex-wrap justify-end [&_button]:h-auto [&_button]:min-h-12 [&_button]:max-w-full [&_button]:whitespace-normal'
              : 'w-full sm:w-auto [&_button]:flex-1 sm:[&_button]:flex-initial',
          )}
        >
          <Button variant="secondary" onClick={onRequestClose}>
            Cancel
          </Button>
          {primaryActions ? (
            typeof primaryActions === 'function' ? (
              primaryActions(selectedItems)
            ) : (
              primaryActions
            )
          ) : (
            <Button
              size="lg"
              onClick={onConfirm}
              disabled={isConfirmDisabled}
              aria-describedby={confirmDescribedBy}
            >
              {confirmLabel}
              {selectedCount > 0 ? ` (${selectedCount})` : ''}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
