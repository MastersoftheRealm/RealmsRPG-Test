'use client';

/**
 * CreatorLayout — Shared page chrome for standalone creators (and crafting)
 * ========================================================================
 * PageContainer + PageHeader + main/sidebar grid. Prefer wrapping routes with
 * CreatorPageShell for auth/load/save; use CreatorLayout directly when actions
 * differ (e.g. crafting Back button).
 */

import { ReactNode } from 'react';
import { PageContainer, PageHeader, type ContainerSize } from '@/components/ui';

export interface CreatorLayoutProps {
  /** Page header icon */
  icon: ReactNode;
  /** Page title */
  title: string;
  /** Short description below title */
  description: string;
  /** Action buttons (e.g. CreatorSaveToolbar) */
  actions: ReactNode;
  /** Main editor content (left 2/3 on large screens) */
  children: ReactNode;
  /** Sidebar content (right 1/3, e.g. CreatorSummaryPanel) */
  sidebar: ReactNode;
  /** Modals and other fragments (Load modal, Login prompt, Publish confirm) */
  modals?: ReactNode | undefined;
  /** PageContainer size (default: xl) */
  size?: ContainerSize | undefined;
  /** Optional className for PageHeader */
  headerClassName?: string | undefined;
  /** Full-width band above the grid (above the summary on mobile), e.g. power variants. */
  aboveGrid?: ReactNode | undefined;
  /**
   * Standalone creators with the phone dock: editor first below md, sidebar
   * only from md up (full summary opens from the dock). Crafting leaves this off.
   */
  hasMobileDock?: boolean | undefined;
}

export function CreatorLayout({
  icon,
  title,
  description,
  actions,
  children,
  sidebar,
  modals,
  size = 'xl',
  headerClassName = 'mb-6',
  aboveGrid,
  hasMobileDock = false,
}: CreatorLayoutProps) {
  return (
    <PageContainer size={size} data-creator-page>
      <PageHeader
        icon={icon}
        title={title}
        description={description}
        actions={actions}
        className={headerClassName}
      />
      {modals}
      {aboveGrid}
      <div className="grid w-full gap-6 md:grid-cols-3">
        <div
          className={
            hasMobileDock
              ? 'order-1 w-full min-w-0 space-y-6 md:col-span-2'
              : 'order-2 w-full min-w-0 space-y-6 md:order-1 md:col-span-2'
          }
        >
          {children}
        </div>
        <div
          className={
            hasMobileDock
              ? 'hidden w-full min-w-0 md:order-2 md:block'
              : 'order-1 w-full min-w-0 md:order-2'
          }
        >
          {sidebar}
        </div>
      </div>
    </PageContainer>
  );
}
