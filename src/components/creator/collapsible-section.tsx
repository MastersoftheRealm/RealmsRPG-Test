/**
 * Collapsible Section
 * ===================
 * Expandable card section for creator optional/primary blocks.
 * Expand control is a dedicated <button> (full-header hit target via overlay).
 * titleAddon, optional Remove, and rightSlot sit above it with pointer-events (no nested interactives).
 * The chevron is always the last column. Optional Remove sits immediately before it.
 * rightSlot (cost badges, trait actions) sits before that column. Below sm, rightSlot
 * wraps onto its own full-width row so the title and collapsedSummary keep the header
 * width. actionsOnOwnRow still wraps those actions under the title below lg
 * (order-last) without moving the chevron.
 * Header stays put on expand (stable expand toggle — content opens below).
 * When expanded, do not reserve an empty summary line (TASK-764) — title size/padding
 * stay the same as collapsed.
 * Expanded: show `subtitle` only. Collapsed: show `subtitle` when present, and
 * `collapsedSummary` on its own line below it when present. If only one is given,
 * show that one. Meta lines wrap (`break-words`) instead of truncating.
 * Cost/count chrome belongs in `rightSlot` (`PointStatus` / `SectionCostBadge`).
 */

'use client';

import { useState, type ElementType, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Card } from '@/components/ui';
import { ConfirmActionModal } from '@/components/patterns';

type CollapsibleSectionRemoveConfirmCopy = {
  title: string;
  description: string;
  confirmLabel: string;
};

export interface CollapsibleSectionProps {
  title: string;
  subtitle?: string | undefined;
  collapsedSummary?: string | undefined;
  optional?: boolean | undefined;
  enabled?: boolean | undefined;
  onEnabledChange?: ((enabled: boolean) => void) | undefined;
  /** Initial expand state (default collapsed). */
  defaultExpanded?: boolean | undefined;
  itemCount?: number | undefined;
  icon?: ReactNode | undefined;
  /**
   * Inline content immediately after the title (e.g. compact InfoTippy).
   * Rendered outside the expand control so it stays interactive without nesting.
   */
  titleAddon?: ReactNode | undefined;
  /** Actions next to the expand control (not nested inside it) */
  rightSlot?: ReactNode | undefined;
  /**
   * When set on an optional section, Remove opens ConfirmActionModal (danger confirm)
   * before calling `onEnabledChange(false)`.
   */
  removeConfirm?: CollapsibleSectionRemoveConfirmCopy | undefined;
  /**
   * Place header actions on their own full-width row below `lg`.
   * Narrow creator headers (several text buttons) otherwise overflow the title row.
   */
  actionsOnOwnRow?: boolean | undefined;
  children: ReactNode;
  className?: string | undefined;
  /**
   * Heading level for the section title. Default `2` for page sections under an `h1`.
   * Use `3` inside dialogs whose accessible name / title is already an `h2` (e.g. deep-dive modals).
   */
  headingLevel?: 2 | 3 | 4 | undefined;
}

export function CollapsibleSection({
  title,
  subtitle,
  collapsedSummary,
  optional = false,
  enabled = true,
  onEnabledChange,
  defaultExpanded = false,
  itemCount,
  icon,
  titleAddon,
  rightSlot,
  removeConfirm,
  actionsOnOwnRow = false,
  children,
  className,
  headingLevel = 2,
}: CollapsibleSectionProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);
  const HeadingTag = `h${headingLevel}` as ElementType;
  const subtitleText = subtitle?.trim() ?? '';
  const collapsedText = collapsedSummary?.trim() ?? '';
  const showSubtitleLine = Boolean(subtitleText);
  const showCollapsedSummaryLine = !isExpanded && Boolean(collapsedText);

  if (optional && !enabled) {
    return (
      <div
        className={cn(
          'rounded-xl border-2 border-dashed border-border-light bg-surface-secondary p-6',
          className,
        )}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3 sm:items-center">
            {icon && (
              <span className="shrink-0 text-2xl text-text-muted" aria-hidden>
                {icon}
              </span>
            )}
            <div className="min-w-0">
              <HeadingTag className="font-bold text-text-secondary dark:text-text-primary">
                {title}
              </HeadingTag>
              {subtitleText ? (
                <p className="line-clamp-2 text-sm text-text-muted sm:line-clamp-none">
                  {subtitleText}
                </p>
              ) : null}
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="w-full shrink-0 sm:w-auto"
            onClick={() => {
              setIsExpanded(true);
              onEnabledChange?.(true);
            }}
          >
            + Enable {title}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Card className={cn('overflow-hidden p-0', className)}>
      <div className="relative p-4">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="absolute inset-0 z-0 rounded-lg transition-colors hover:bg-surface-alt/80"
          aria-expanded={isExpanded}
          aria-label={isExpanded ? `Collapse ${title}` : `Expand ${title}`}
        />
        <div
          className={cn(
            'pointer-events-none relative z-10 flex items-start gap-2',
            (rightSlot || actionsOnOwnRow) && 'max-sm:flex-wrap',
            actionsOnOwnRow && 'flex-wrap',
          )}
        >
          {icon && <span className="flex-shrink-0 text-xl">{icon}</span>}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <HeadingTag className="font-bold text-primary-fg">{title}</HeadingTag>
              {titleAddon ? (
                <span className="pointer-events-auto inline-flex items-center">{titleAddon}</span>
              ) : null}
              {itemCount !== undefined && itemCount > 0 && (
                <span className="text-xs text-text-muted">({itemCount})</span>
              )}
            </div>
            {showSubtitleLine ? (
              <p className="mt-0.5 text-sm break-words text-text-muted">{subtitleText}</p>
            ) : null}
            {showCollapsedSummaryLine ? (
              <p className="mt-0.5 text-sm break-words text-text-muted">{collapsedText}</p>
            ) : null}
          </div>
          {rightSlot ? (
            <div
              className={cn(
                'pointer-events-auto flex items-center gap-2',
                'max-sm:order-last max-sm:w-full max-sm:basis-full max-sm:flex-wrap max-sm:pt-1',
                actionsOnOwnRow
                  ? 'min-w-0 basis-full flex-wrap max-lg:order-last max-lg:w-full lg:flex-shrink-0 lg:basis-auto'
                  : 'flex-shrink-0 self-center',
              )}
            >
              {rightSlot}
            </div>
          ) : null}
          <div
            className={cn(
              'flex flex-shrink-0 items-center self-start pt-0.5',
              !rightSlot && 'ml-auto',
              rightSlot && 'max-sm:ml-auto',
              actionsOnOwnRow && 'max-lg:ml-auto',
              optional ? 'gap-6' : 'justify-end sm:min-w-[5.75rem]',
            )}
          >
            {optional ? (
              <div className="pointer-events-auto flex items-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (removeConfirm) {
                      setShowRemoveConfirm(true);
                      return;
                    }
                    onEnabledChange?.(false);
                  }}
                  className="shrink-0 whitespace-nowrap text-danger-fg hover:bg-danger-light"
                >
                  Remove
                </Button>
              </div>
            ) : null}
            <span className="flex-shrink-0 text-text-muted" aria-hidden>
              {isExpanded ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
            </span>
          </div>
        </div>
      </div>

      {isExpanded && <div className="p-4 pt-0">{children}</div>}
      {optional && removeConfirm ? (
        <ConfirmActionModal
          isOpen={showRemoveConfirm}
          onClose={() => setShowRemoveConfirm(false)}
          onConfirm={() => {
            setShowRemoveConfirm(false);
            setIsExpanded(false);
            onEnabledChange?.(false);
          }}
          title={removeConfirm.title}
          description={removeConfirm.description}
          confirmLabel={removeConfirm.confirmLabel}
          confirmVariant="danger"
        />
      ) : null}
    </Card>
  );
}
