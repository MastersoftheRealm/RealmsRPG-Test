/**
 * Collapsible Section
 * ===================
 * Expandable card section for creator optional/primary blocks.
 * Expand control is a dedicated <button> (full-header hit target via overlay).
 * titleAddon, optional Remove, and rightSlot sit above it with pointer-events (no nested interactives).
 * The chevron is always the last column, vertically centered in the header (title + subtitle).
 * Optional Remove sits immediately before it.
 * rightSlot (cost badges, trait actions) sits before that column. actionsOnOwnRow still
 * wraps those actions under the title below lg (order-last) without moving the chevron.
 * Header stays put on expand (stable expand toggle — content opens below).
 * When expanded, do not reserve an empty summary line (TASK-764) — title size/padding
 * stay the same as collapsed.
 */

'use client';

import { useState, type ElementType, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Card } from '@/components/ui';
import { ConfirmActionModal, PointStatus } from '@/components/patterns';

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
  points?: { spent: number; total: number } | undefined;
  /** Unit after the compact counter. Default `pts`. Inventory uses `c`. */
  pointsUnit?: string | undefined;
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
  points,
  pointsUnit = 'pts',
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
  const metaText = isExpanded ? subtitleText : collapsedText || subtitleText;
  const showMetaLine = Boolean(metaText);
  // Creature feats pass remaining points in `spent` (shown as remaining/total).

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
    <Card
      className={cn(
        'overflow-hidden p-0 transition-colors duration-150',
        'has-[button.collapse-toggle:focus-visible]:bg-surface-alt/25 has-[button.collapse-toggle:hover]:bg-surface-alt/25',
        className,
      )}
    >
      <div className={cn('relative p-4', isExpanded && 'border-b border-border-light')}>
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="collapse-toggle absolute inset-0 z-0 rounded-lg focus-visible:ring-2 focus-visible:ring-primary-outline-border focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none"
          aria-expanded={isExpanded}
          aria-label={isExpanded ? `Collapse ${title}` : `Expand ${title}`}
        />
        <div
          className={cn(
            'pointer-events-none relative z-10 flex items-start gap-2',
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
              {points ? (
                <span className="pointer-events-none inline-flex shrink-0 items-baseline gap-1">
                  <PointStatus
                    variant="compact"
                    emphasis="subtle"
                    total={points.total}
                    spent={points.total - points.spent}
                    metric="remaining"
                    className="px-2 py-0.5 text-xs font-medium"
                  />
                  <span className="text-xs font-medium text-text-muted">{pointsUnit}</span>
                </span>
              ) : null}
              {itemCount !== undefined && itemCount > 0 && (
                <span className="text-xs text-text-muted">({itemCount})</span>
              )}
            </div>
            {showMetaLine ? (
              <p className="mt-0.5 truncate text-sm text-text-muted">{metaText}</p>
            ) : null}
          </div>
          {rightSlot ? (
            <div
              className={cn(
                'pointer-events-auto flex items-center gap-2',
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
              'flex flex-shrink-0 items-center self-center',
              !rightSlot && 'ml-auto',
              actionsOnOwnRow && 'max-lg:ml-auto',
              optional ? 'gap-6' : 'min-w-[5.75rem] justify-end',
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

      {isExpanded ? <div className="p-4">{children}</div> : null}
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
