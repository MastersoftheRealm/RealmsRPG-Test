'use client';

/**
 * CreatorSaveToolbar — Unified save/load/reset actions for standalone creators
 * ==========================================================================
 * My / Public / Admin library save target (admin), Load, Reset, Save. Used by CreatorPageShell.
 */

import { useId, type ReactNode } from 'react';
import { FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui';
import { SegmentedControl } from '@/components/patterns';
import { CREATOR_SAVE_AS_COPY_LABEL } from '@/lib/creator/creator-save-as-copy';
import { CREATOR_SAVE_TARGET_OPTIONS, type CreatorSaveTarget } from '@/lib/library/catalog-listing';

/** Muted field treatment so a disabled Save is distinct from the solid primary button. */
export const CREATOR_SAVE_DISABLED_CLASS =
  'disabled:pointer-events-auto disabled:cursor-not-allowed disabled:border-border-light disabled:bg-surface-alt disabled:text-text-muted disabled:opacity-60 disabled:hover:border-border-light disabled:hover:bg-surface-alt disabled:hover:text-text-muted';

export interface CreatorSaveToolbarProps {
  saveTarget: CreatorSaveTarget;
  onSaveTargetChange: (target: CreatorSaveTarget) => void;
  onSave: () => void | Promise<void>;
  /** My library copy of the open row (86e3mm3ax). Omit when not available. */
  onSaveAsCopy?: (() => void | Promise<void>) | undefined;
  onLoad: () => void;
  onReset: () => void;
  saving: boolean;
  saveDisabled?: boolean | undefined;
  /** Shown beside Save and linked with aria-describedby while Save is disabled. */
  saveDisabledReason?: string | undefined;
  showSaveTarget?: boolean | undefined;
  user: unknown;
  /**
   * When false, Load is usable while logged out (species creator).
   * Affects Load button aria/tooltip only — shell still owns the auth gate.
   */
  requireAuthToLoad?: boolean | undefined;
  className?: string | undefined;
  /** Optional InfoTippy beside Load */
  loadHelp?: ReactNode | undefined;
  /** Optional InfoTippy beside Reset */
  resetHelp?: ReactNode | undefined;
}

export function CreatorSaveToolbar({
  saveTarget,
  onSaveTargetChange,
  onSave,
  onSaveAsCopy,
  onLoad,
  onReset,
  saving,
  saveDisabled = false,
  saveDisabledReason,
  showSaveTarget = false,
  user,
  requireAuthToLoad = true,
  loadHelp,
  resetHelp,
}: CreatorSaveToolbarProps) {
  const loadNeedsLogin = requireAuthToLoad && !user;
  const loadLabel = loadNeedsLogin ? 'Log in to load from library' : 'Load from library';
  const reasonId = useId();
  const showReason = saveDisabled && !!saveDisabledReason;
  const saveDisabledClass = !saving && saveDisabled ? CREATOR_SAVE_DISABLED_CLASS : undefined;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showSaveTarget && (
        <SegmentedControl
          value={saveTarget}
          onChange={onSaveTargetChange}
          options={CREATOR_SAVE_TARGET_OPTIONS}
          aria-label="Save to my library, public library, or admin library"
        />
      )}
      <span className="inline-flex items-center gap-1">
        <Button variant="secondary" onClick={onLoad} title={loadLabel} aria-label={loadLabel}>
          <FolderOpen className="h-5 w-5" />
          Load
        </Button>
        {loadHelp}
      </span>
      <span className="inline-flex items-center gap-1">
        <Button variant="secondary" onClick={onReset} aria-label="Reset creator form">
          Reset
        </Button>
        {resetHelp}
      </span>
      {onSaveAsCopy ? (
        <Button
          variant="secondary"
          onClick={() => void onSaveAsCopy()}
          disabled={saving || saveDisabled}
          className={saveDisabledClass}
          aria-label={CREATOR_SAVE_AS_COPY_LABEL}
        >
          {CREATOR_SAVE_AS_COPY_LABEL}
        </Button>
      ) : null}
      {/* Below md the primary Save lives on the creator dock; Save as copy stays here. */}
      <span className="max-md:hidden">
        <Button
          onClick={onSave}
          disabled={saving || saveDisabled}
          className={saveDisabledClass}
          isLoading={saving}
          aria-label={saving ? 'Saving' : 'Save'}
          aria-describedby={showReason ? reasonId : undefined}
          title={showReason ? saveDisabledReason : undefined}
        >
          {saving ? 'Saving...' : 'Save'}
        </Button>
      </span>
      {showReason ? (
        <p id={reasonId} className="basis-full text-sm text-warning-fg" role="status">
          {saveDisabledReason}
        </p>
      ) : null}
    </div>
  );
}
