'use client';

/**
 * CreatorMobileDock — phone cost + Save bar for standalone creators.
 * =================================================================
 * Single owner is CreatorPageShell. Cost values are read from the same
 * CreatorSummaryPanel already passed as `sidebar` (no second calculation).
 * Visible below md only; crafting / guided / sheet never mount this.
 */

import {
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Button } from '@/components/ui';
import { CREATOR_SAVE_DISABLED_CLASS } from './CreatorSaveToolbar';
import { CreatorSummaryPanel, type CreatorSummaryPanelProps } from './creator-summary-panel';

type CreatorDockStat = {
  label: string;
  value: string | number;
};

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'radio',
  'range',
  'submit',
  'reset',
  'hidden',
  'file',
  'color',
  'image',
]);

function isCreatorTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(target.type);
  }
  return false;
}

function isInsideDockChrome(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('[data-creator-mobile-dock], [data-creator-mobile-summary]'));
}

function walkReactNodes(node: ReactNode, visit: (element: ReactElement) => void): void {
  if (node == null || typeof node === 'boolean') return;
  if (Array.isArray(node)) {
    for (const child of node) walkReactNodes(child, visit);
    return;
  }
  if (!isValidElement(node)) return;
  visit(node);
  const props = node.props as { children?: ReactNode };
  walkReactNodes(props.children, visit);
}

function formatDockValue(value: string | number): string {
  return typeof value === 'number' ? value.toLocaleString() : value;
}

/** Read live player-facing stats from the existing summary panel element. */
function collectCreatorDockStats(sidebar: ReactNode): CreatorDockStat[] {
  const stats: CreatorDockStat[] = [];
  walkReactNodes(sidebar, (element) => {
    if (element.type !== CreatorSummaryPanel) return;
    const props = element.props as CreatorSummaryPanelProps;
    if (props.costStats && props.costStats.length > 0) {
      for (const stat of props.costStats) {
        stats.push({ label: stat.label, value: stat.value });
      }
      return;
    }
    if (props.resourceBoxes && props.resourceBoxes.length > 0) {
      for (const box of props.resourceBoxes) {
        stats.push({ label: box.label, value: box.value });
      }
      return;
    }
    if (props.statRows && props.statRows.length > 0) {
      for (const row of props.statRows.slice(0, 2)) {
        stats.push({ label: row.label, value: row.value });
      }
    }
  });
  return stats;
}

export interface CreatorMobileDockProps {
  sidebar: ReactNode;
  onSave: () => void | Promise<void>;
  saving: boolean;
  saveDisabled?: boolean | undefined;
  saveDisabledReason?: string | undefined;
}

export function CreatorMobileDock({
  sidebar,
  onSave,
  saving,
  saveDisabled = false,
  saveDisabledReason,
}: CreatorMobileDockProps) {
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [keyboardHidden, setKeyboardHidden] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const reasonId = useId();
  const stats = collectCreatorDockStats(sidebar);
  const showReason = saveDisabled && !!saveDisabledReason;
  const saveDisabledClass = !saving && saveDisabled ? CREATOR_SAVE_DISABLED_CLASS : undefined;

  useEffect(() => {
    const syncFromTarget = (target: EventTarget | null) => {
      if (isInsideDockChrome(target)) {
        setKeyboardHidden(false);
        return;
      }
      const creatorPage = target instanceof Element ? target.closest('[data-creator-page]') : null;
      if (!creatorPage) {
        setKeyboardHidden(false);
        return;
      }
      setKeyboardHidden(isCreatorTextEntry(target));
    };

    const onFocusIn = (event: FocusEvent) => {
      syncFromTarget(event.target);
    };

    const onFocusOut = () => {
      requestAnimationFrame(() => {
        syncFromTarget(document.activeElement);
      });
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  useEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;

    const applyHeight = () => {
      const height = dock.offsetHeight;
      if (height > 0) {
        document.documentElement.style.setProperty('--creator-mobile-dock-height', `${height}px`);
      }
    };

    applyHeight();
    const observer = new ResizeObserver(applyHeight);
    observer.observe(dock);
    return () => {
      observer.disconnect();
    };
  }, [summaryOpen, stats.length, showReason]);

  return (
    <>
      {summaryOpen ? (
        <div
          data-creator-mobile-summary
          className="creator-mobile-summary-sheet md:hidden"
          role="region"
          aria-label="Summary"
        >
          {sidebar}
        </div>
      ) : null}
      <div
        ref={dockRef}
        data-creator-mobile-dock
        data-keyboard-hidden={keyboardHidden ? 'true' : 'false'}
        className="creator-mobile-dock md:hidden"
      >
        <div className="flex min-w-0 flex-1 items-center gap-x-3 overflow-x-auto">
          {stats.map((stat) => (
            <div key={stat.label} className="shrink-0">
              <div className="text-sm font-bold text-text-primary tabular-nums">
                {formatDockValue(stat.value)}
              </div>
              <div className="text-[10px] font-semibold tracking-wide whitespace-nowrap text-text-muted uppercase">
                {stat.label}
              </div>
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="secondary"
          aria-expanded={summaryOpen}
          onClick={() => setSummaryOpen((open) => !open)}
        >
          Summary
        </Button>
        <Button
          type="button"
          onClick={() => void onSave()}
          disabled={saving || saveDisabled}
          className={saveDisabledClass}
          isLoading={saving}
          aria-label={saving ? 'Saving' : 'Save'}
          aria-describedby={showReason ? reasonId : undefined}
          title={showReason ? saveDisabledReason : undefined}
        >
          {saving ? 'Saving...' : 'Save'}
        </Button>
        {showReason ? (
          <p id={reasonId} className="basis-full text-sm text-warning-fg" role="status">
            {saveDisabledReason}
          </p>
        ) : null}
      </div>
    </>
  );
}
