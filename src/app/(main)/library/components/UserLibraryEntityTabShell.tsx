'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Plus, RefreshCw } from 'lucide-react';
import {
  ConfirmActionModal,
  ErrorDisplay,
  ListHeader,
  ListSearchToolbar,
  GRID_LIST_ROW_ACTION_ICON_BUTTON_SIZE,
  GRID_LIST_ROW_ACTION_ICON_CLASS,
  type ListColumn,
  type ListHeaderRowChrome,
  type SortState,
} from '@/components/patterns';
import { Button, EmptyState, IconButton, LoadingState } from '@/components/ui';
import { useAuth } from '@/hooks';
import { GUEST_MY_LIBRARY_EMPTY_MESSAGE } from '@/lib/guest-local/copy';
import type {
  LibraryEntityTabBasicLabels,
  LibraryEntityTabLabels,
} from './library-entity-tab.types';

type UserLibraryEntityTabShellBaseProps = {
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  totalCount: number;
  emptyIcon: ReactNode;
  search: string;
  onSearchChange: (value: string) => void;
  sortState: SortState;
  onSort: (key: string) => void;
  headerColumns: ListColumn[];
  gridColumns: string;
  /** Pair with GridListRow `thumbnail` (species/equipment art column). */
  hasThumbnailColumn?: boolean | undefined;
  /** Reserve header space for edit/delete/rightSlot (must match GridListRow actions). TASK-631 CI enforces pairing. */
  rowChrome?: ListHeaderRowChrome | undefined;
  filteredCount: number;
  children: ReactNode;
  listClassName?: string | undefined;
  /** Optional content after the list (e.g. RollLog). */
  afterList?: ReactNode | undefined;
  /** Filter panel body only — ListSearchToolbar wraps FilterSection compact (TASK-721). */
  filters?: ReactNode | undefined;
  /** Active-filter badge on the collapsed Filters toggle. */
  filterActiveCount?: number | undefined;
  /** Overrides `searchEmptyTitle` when the current filter set yields zero rows. */
  filterEmptyTitle?: string | undefined;
};

type UserLibraryEntityTabShellSyncProps = UserLibraryEntityTabShellBaseProps & {
  /** Full sync/duplicate chrome (default). */
  enableSync?: true | undefined;
  labels: LibraryEntityTabLabels;
  driftedCount: number;
  syncingAll: boolean;
  showSyncAllConfirm: boolean;
  onOpenSyncAllConfirm: () => void;
  onCloseSyncAllConfirm: () => void;
  onConfirmSyncAll: () => void;
  duplicateConfirm: { id: string; name: string } | null;
  onCloseDuplicate: () => void;
  onConfirmDuplicate: () => void;
  duplicatePending: boolean;
};

type UserLibraryEntityTabShellBasicProps = UserLibraryEntityTabShellBaseProps & {
  /**
   * List chrome only (Enhanced tab): search / sort / empty / error / rows.
   * Omits sync-all toolbar **and** duplicate confirm modals (no patch-sync entity).
   */
  enableSync: false;
  labels: LibraryEntityTabBasicLabels;
};

type UserLibraryEntityTabShellProps =
  | UserLibraryEntityTabShellSyncProps
  | UserLibraryEntityTabShellBasicProps;

function isSyncMode(
  props: UserLibraryEntityTabShellProps,
): props is UserLibraryEntityTabShellSyncProps {
  return props.enableSync !== false;
}

/**
 * Shared My Library toolbar + list chrome (ADR-0001).
 * Default = sync + duplicate; `enableSync={false}` = list chrome only (no sync-all, no duplicate).
 */
export function UserLibraryEntityTabShell(props: UserLibraryEntityTabShellProps) {
  const { user } = useAuth();
  const {
    labels,
    isLoading,
    error,
    onRetry,
    totalCount,
    emptyIcon,
    search,
    onSearchChange,
    sortState,
    onSort,
    headerColumns,
    gridColumns,
    hasThumbnailColumn = false,
    rowChrome,
    filteredCount,
    children,
    listClassName = 'flex flex-col gap-1 mt-2',
    afterList,
    filters,
    filterActiveCount,
    filterEmptyTitle,
  } = props;
  const syncEnabled = isSyncMode(props);

  if (error) {
    return (
      <ErrorDisplay
        message={labels.loadErrorMessage}
        subMessage="Please try again later"
        onRetry={onRetry}
      />
    );
  }

  if (!isLoading && totalCount === 0) {
    return (
      <EmptyState
        icon={emptyIcon}
        title={labels.emptyTitle}
        message={!user ? GUEST_MY_LIBRARY_EMPTY_MESSAGE : labels.emptyMessage}
        action={
          <Button asChild>
            <Link href={labels.createHref}>
              <Plus className="h-4 w-4" />
              {labels.createLabel}
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <div>
      <ListSearchToolbar
        search={search}
        onSearchChange={onSearchChange}
        placeholder={labels.searchPlaceholder}
        trailing={
          syncEnabled ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={props.onOpenSyncAllConfirm}
              disabled={props.driftedCount === 0 || props.syncingAll}
            >
              <RefreshCw className={`h-4 w-4 ${props.syncingAll ? 'animate-spin' : ''}`} />
              Sync with current patch
              {props.driftedCount > 0 ? ` (${props.driftedCount})` : ''}
            </Button>
          ) : null
        }
        filters={filters}
        filterActiveCount={filterActiveCount}
      />

      <ListHeader
        columns={headerColumns}
        gridColumns={gridColumns}
        sortState={sortState}
        onSort={onSort}
        hasThumbnailColumn={hasThumbnailColumn}
        rowChrome={rowChrome}
      />

      <div className={listClassName}>
        {isLoading ? (
          <LoadingState />
        ) : filteredCount === 0 ? (
          <EmptyState title={filterEmptyTitle ?? labels.searchEmptyTitle} size="sm" />
        ) : (
          children
        )}
      </div>

      {afterList}

      {syncEnabled ? (
        <>
          <ConfirmActionModal
            isOpen={!!props.duplicateConfirm}
            onClose={props.onCloseDuplicate}
            onConfirm={props.onConfirmDuplicate}
            title={props.labels.duplicateTitle}
            description={
              props.duplicateConfirm
                ? `Create a copy of "${props.duplicateConfirm.name}" in your library?`
                : ''
            }
            confirmLabel="Duplicate"
            loadingLabel="Duplicating..."
            isLoading={props.duplicatePending}
            icon="copy"
          />

          <ConfirmActionModal
            isOpen={props.showSyncAllConfirm}
            onClose={props.onCloseSyncAllConfirm}
            onConfirm={props.onConfirmSyncAll}
            title="Sync with current patch?"
            description={`Sync ${props.driftedCount} ${
              props.driftedCount === 1 ? props.labels.entitySingular : props.labels.entityPlural
            } to current patch rules. ${props.labels.syncAllRemovedRefsHint}`}
            confirmLabel="Sync all"
            loadingLabel="Syncing..."
            isLoading={props.syncingAll}
          />
        </>
      ) : null}
    </div>
  );
}

/** Per-row sync IconButton shared by GridListRow / CreatureStatBlock. */
export function LibrarySyncRowAction({
  syncing,
  onSync,
}: {
  syncing: boolean;
  onSync: () => void;
}) {
  return (
    <IconButton
      variant="ghost"
      size={GRID_LIST_ROW_ACTION_ICON_BUTTON_SIZE}
      onClick={(e) => {
        e.stopPropagation();
        onSync();
      }}
      label="Sync with current patch"
      className="text-text-secondary hover:text-text-primary"
    >
      <RefreshCw
        className={`${GRID_LIST_ROW_ACTION_ICON_CLASS} ${syncing ? 'animate-spin' : ''}`}
      />
    </IconButton>
  );
}
