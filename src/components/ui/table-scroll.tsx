/**
 * TableScroll — horizontal scroll wrapper for data tables on narrow viewports.
 * `relative` is the C6 containing block so `sr-only` headers cannot expand the ICB.
 * Keyboard: tabIndex 0 + region so arrow keys can scroll the overflow (WCAG 2.1.1).
 * See MOBILE_UX.md § Lists and tables / C6.
 */

import * as React from 'react';
import { cn } from '@/lib/utils/cn';

interface TableScrollProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function TableScroll({
  children,
  className,
  'aria-label': ariaLabel = 'Scrollable table',
  ...props
}: TableScrollProps) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={ariaLabel}
      className={cn(
        'relative max-w-full min-w-0 overflow-x-auto focus-visible:ring-2 focus-visible:ring-primary-outline-border focus-visible:ring-offset-2 focus-visible:outline-none',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
