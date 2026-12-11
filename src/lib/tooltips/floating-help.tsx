'use client';

/**
 * Shared Floating UI panel + placement helpers for contextual help.
 *
 * Lineage: Collin PR #14 (`286064c6`) — Tippy removal, flip/shift/arrow, fallback
 * placements. Refactored here during KadinBranch merge so `InfoTippy` and
 * `@/components/ui/tooltip` share one implementation.
 *
 * Onboarding: `src/lib/tooltips/README.md`
 */

/* eslint-disable react-hooks/refs -- Floating UI positions with ref callbacks and arrow refs during render. */

import {
  FloatingArrow,
  FloatingPortal,
  arrow as arrowMiddleware,
  autoUpdate,
  flip,
  offset,
  shift,
  size as floatingSizeMiddleware,
  useFloating,
  useTransitionStyles,
  type Placement,
} from '@floating-ui/react';
import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils';
import type { TooltipPlacement } from '@/types/tooltips';

const FLOATING_HELP_MAX_WIDTH_PX = 320;
const FLOATING_HELP_MIN_WIDTH_PX = 220;

/** Collin's fallback placement order — keeps tooltips on-screen near edges. */
function getTooltipFallbackPlacements(placement: TooltipPlacement): Placement[] {
  switch (placement) {
    case 'left':
      return ['right', 'top', 'bottom'];
    case 'right':
      return ['left', 'top', 'bottom'];
    case 'bottom':
      return ['top', 'right', 'left'];
    case 'top':
    default:
      return ['bottom', 'right', 'left'];
  }
}

export function useFloatingHelpPopover({
  open,
  onOpenChange,
  placement,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placement: TooltipPlacement;
}) {
  const arrowRef = useRef<SVGSVGElement | null>(null);

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange,
    placement,
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip({ fallbackPlacements: getTooltipFallbackPlacements(placement) }),
      shift({ padding: 8 }),
      arrowMiddleware({ element: arrowRef, padding: 8 }),
      floatingSizeMiddleware({
        apply({ availableWidth, elements }) {
          Object.assign(elements.floating.style, {
            maxWidth: `${Math.min(FLOATING_HELP_MAX_WIDTH_PX, availableWidth)}px`,
            minWidth: `${FLOATING_HELP_MIN_WIDTH_PX}px`,
          });
        },
      }),
    ],
  });

  const { isMounted, styles: transitionStyles } = useTransitionStyles(context, {
    duration: { open: 150, close: 100 },
    initial: { opacity: 0 },
    open: { opacity: 1 },
    close: { opacity: 0 },
  });

  return {
    refs,
    floatingStyles,
    transitionStyles,
    isMounted,
    context,
    arrowRef,
  };
}

export function floatingHelpPanelPointerClass(
  interactive: boolean,
): 'pointer-events-auto' | 'pointer-events-none' {
  return interactive ? 'pointer-events-auto' : 'pointer-events-none';
}

interface FloatingHelpPanelProps {
  id?: string | undefined;
  refs: ReturnType<typeof useFloatingHelpPopover>['refs'];
  floatingStyles: CSSProperties;
  transitionStyles: CSSProperties;
  isMounted: boolean;
  context: ReturnType<typeof useFloatingHelpPopover>['context'];
  arrowRef: ReturnType<typeof useFloatingHelpPopover>['arrowRef'];
  interactive?: boolean | undefined;
  className?: string | undefined;
  getFloatingProps: (userProps?: HTMLAttributes<HTMLDivElement>) => Record<string, unknown>;
  children: ReactNode;
}

/** Shared popover chrome: portal, arrow, fade transition, design-system z-index. */
export function FloatingHelpPanel({
  id,
  refs,
  floatingStyles,
  transitionStyles,
  isMounted,
  context,
  arrowRef,
  interactive = false,
  className,
  getFloatingProps,
  children,
}: FloatingHelpPanelProps) {
  const floatingNodeRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!isMounted) return;
    const node = floatingNodeRef.current;
    if (!node || node.matches(':popover-open')) return;
    node.showPopover();
    return () => {
      if (node.matches(':popover-open')) node.hidePopover();
    };
  }, [isMounted]);

  if (!isMounted) return null;

  // DESIGN_INTENT: `popover=manual` paints on the top layer, above the sticky header
  // (z-header inside overflow-x-clip) and above section cards. Opacity stays on the
  // inner copy so the plate itself is never semi-transparent.
  const floatingProps = getFloatingProps({
    id,
    className: cn(
      'floating-help-popover rounded-lg border border-border-light bg-surface-alt text-text-primary shadow-overlay text-left',
      'outline-none p-3',
      floatingHelpPanelPointerClass(interactive),
      className,
    ),
    style: {
      ...floatingStyles,
      right: 'auto',
      bottom: 'auto',
      margin: 0,
      backgroundColor: 'var(--color-surface-alt)',
    } as CSSProperties,
  }) as HTMLAttributes<HTMLDivElement>;

  return (
    <FloatingPortal>
      <div
        ref={(node) => {
          floatingNodeRef.current = node;
          if (node && !node.matches(':popover-open')) node.showPopover();
          refs.setFloating(node);
        }}
        popover="manual"
        {...floatingProps}
      >
        <div className="will-change-opacity" style={transitionStyles as CSSProperties}>
          <FloatingArrow
            ref={arrowRef}
            context={context}
            width={14}
            height={7}
            tipRadius={2}
            fill="var(--color-surface-alt)"
            stroke="var(--color-border-light)"
            strokeWidth={1}
          />
          {children}
        </div>
      </div>
    </FloatingPortal>
  );
}
