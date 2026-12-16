/**
 * GuidedCreatorShell
 * ==================
 * Orchestrates the guided character creator.
 */

'use client';

import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { Button, TabNavOverflowScroller } from '@/components/ui';
import { ConfirmActionModal, InfoTippy } from '@/components/patterns';
import { ChevronDown, RotateCcw } from 'lucide-react';
import {
  useGuidedCreatorStore,
  GUIDED_CHAPTERS,
  GUIDED_SUBSTEP_ORDER,
  type GuidedSubStep,
} from '@/stores/guided-creator-store';
import { guidedChapterRailBlockerDisplayTitle } from '@/lib/guided-creator/chapter-rail-lock';
import { GuidedCreatorPageShell } from './guided-creator-page-shell';
import { CharacterPreviewPanel } from './character-preview-panel';
import { GUIDED_CREATOR_COPY } from '@/lib/constants/site-copy';
import { guidedChapterProgressTitle } from '@/lib/guided-creator/chapter-progress-label';
import { useGuidedCombatSeed } from './steps/use-powers-techniques-selection';
import {
  PathStep,
  SpeciesStep,
  AncestryStep,
  AbilitiesStep,
  SkillsStep,
  ArchetypeFeatsStep,
  CharacterFeatStep,
  LoadoutStep,
  PowersTechniquesStep,
  RevealStep,
} from './steps';

const shellCopy = GUIDED_CREATOR_COPY.shell;

const STEP_COMPONENTS: Record<GuidedSubStep, React.ComponentType> = {
  path: PathStep,
  species: SpeciesStep,
  ancestry: AncestryStep,
  abilities: AbilitiesStep,
  skills: SkillsStep,
  'archetype-feats': ArchetypeFeatsStep,
  'character-feat': CharacterFeatStep,
  loadout: LoadoutStep,
  'powers-techniques': PowersTechniquesStep,
  reveal: RevealStep,
};

function ChapterRail({ className }: { className?: string | undefined }) {
  const { currentSubStep, draft, isSubStepSatisfied, canNavigateToSubStep, setSubStep } =
    useGuidedCreatorStore();
  const activeChapterIndex = GUIDED_CHAPTERS.findIndex((c) => c.subSteps.includes(currentSubStep));

  return (
    <nav aria-label="Creation chapters" className={cn(className)}>
      <TabNavOverflowScroller
        as="ol"
        overflowSignature={currentSubStep}
        listClassName="gap-2 pb-1"
        previousAriaLabel="Show previous chapters"
        nextAriaLabel="Show more chapters"
      >
        {GUIDED_CHAPTERS.map((chapter, index) => {
          const isActive = index === activeChapterIndex;
          // ✓ only for chapters the player has moved past — Equipment and Powers hold no
          // required picks, so "satisfied" alone would tick them before they are reached.
          const isComplete =
            index < activeChapterIndex && chapter.subSteps.every(isSubStepSatisfied);
          const firstSub = chapter.subSteps[0];
          if (firstSub === undefined) return null;
          const canOpen = canNavigateToSubStep(firstSub);
          const blockerDisplayTitle = canOpen
            ? null
            : guidedChapterRailBlockerDisplayTitle(
                firstSub,
                GUIDED_CHAPTERS,
                GUIDED_SUBSTEP_ORDER,
                draft,
              );
          const lockedTooltip =
            blockerDisplayTitle !== null
              ? shellCopy.chapterRail.lockedTooltip(blockerDisplayTitle)
              : null;

          const chapterButton = (
            <button
              type="button"
              onClick={() => {
                if (!canOpen) return;
                setSubStep(firstSub);
              }}
              onKeyDown={(event) => {
                if (!canOpen && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                }
              }}
              aria-disabled={!canOpen || undefined}
              aria-current={isActive ? 'step' : undefined}
              aria-label={
                !canOpen ? shellCopy.chapterRail.lockedAriaLabel(chapter.title) : undefined
              }
              className={cn(
                'flex min-h-11 items-center gap-2 rounded-pill border px-3 py-2 text-sm font-medium transition-colors',
                isActive && 'border-primary-button bg-primary-button text-text-on-dark shadow-card',
                !isActive &&
                  isComplete &&
                  'border-success-200/60 bg-success-light text-success-fg dark:border-success-800/40',
                !isActive &&
                  !isComplete &&
                  canOpen &&
                  'border-border-light bg-surface text-text-secondary hover:bg-surface-alt',
                !isActive &&
                  !isComplete &&
                  !canOpen &&
                  'cursor-not-allowed border-border-light bg-surface text-text-muted',
              )}
            >
              <span
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-pill font-display text-xs font-bold',
                  isActive
                    ? 'bg-text-on-dark/20 text-text-on-dark'
                    : isComplete
                      ? 'bg-success-fg/15 text-success-fg'
                      : 'bg-surface-alt text-text-secondary',
                )}
                aria-hidden="true"
              >
                {isComplete && !isActive ? '✓' : index + 1}
              </span>
              <span className="font-nunito whitespace-nowrap">
                {isActive
                  ? (guidedChapterProgressTitle(currentSubStep, chapter) ?? chapter.title)
                  : chapter.title}
              </span>
            </button>
          );

          return (
            <li key={chapter.id} className="shrink-0">
              {lockedTooltip ? (
                <InfoTippy
                  content={lockedTooltip}
                  label={shellCopy.chapterRail.lockedAriaLabel(chapter.title)}
                  placement="bottom"
                >
                  {chapterButton}
                </InfoTippy>
              ) : (
                chapterButton
              )}
            </li>
          );
        })}
      </TabNavOverflowScroller>
    </nav>
  );
}

export function GuidedCreatorShell() {
  const { currentSubStep, resetCreator } = useGuidedCreatorStore();
  useGuidedCombatSeed();
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [showRestart, setShowRestart] = useState(false);

  const StepComponent = STEP_COMPONENTS[currentSubStep];
  const activeChapterIndex = GUIDED_CHAPTERS.findIndex((c) => c.subSteps.includes(currentSubStep));
  const activeChapter = activeChapterIndex >= 0 ? GUIDED_CHAPTERS[activeChapterIndex] : null;
  const chapterNumber = activeChapterIndex >= 0 ? activeChapterIndex + 1 : 1;

  const progressLabel = useMemo(() => {
    if (!activeChapter) return shellCopy.stepProgressFallback;
    const title = guidedChapterProgressTitle(currentSubStep, activeChapter) ?? activeChapter.title;
    return `Chapter ${chapterNumber} of ${GUIDED_CHAPTERS.length} · ${title}`;
  }, [activeChapter, chapterNumber, currentSubStep]);

  const isRevealStep = currentSubStep === 'reveal';

  return (
    <GuidedCreatorPageShell
      compact
      subtitle={progressLabel}
      actions={
        <Button
          variant="outline"
          onClick={() => setShowRestart(true)}
          className={cn(
            'min-h-11',
            'border-primary-outline-border text-primary-outline-fg',
            'dark:border-text-on-dark/80 dark:bg-text-on-dark/10 dark:text-text-on-dark dark:hover:bg-text-on-dark/20',
          )}
        >
          <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" />
          {shellCopy.restart}
        </Button>
      }
    >
      <div
        className={cn(
          'sticky top-0 z-20 -mx-4 mb-4 px-4 py-2.5',
          'bg-background md:bg-background/95 md:backdrop-blur-md',
          'border-b border-border-light shadow-sm dark:border-border',
        )}
      >
        <ChapterRail />
      </div>

      {!isRevealStep && (
        <div className="mb-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMobilePreviewOpen((o) => !o)}
            aria-expanded={mobilePreviewOpen}
            className="flex min-h-11 w-full items-center justify-between rounded-card border border-border-light bg-surface-alt/60 px-4 py-3 font-nunito text-sm font-medium text-text-primary shadow-card dark:border-border"
          >
            {shellCopy.previewToggle}
            <ChevronDown
              className={cn('h-4 w-4 transition-transform', mobilePreviewOpen && 'rotate-180')}
              aria-hidden="true"
            />
          </button>
          {mobilePreviewOpen && <CharacterPreviewPanel variant="strip" className="mt-2" />}
        </div>
      )}

      {!isRevealStep && <CharacterPreviewPanel variant="strip" className="mb-4 hidden lg:flex" />}

      <div
        className={cn(
          'rounded-card border border-border-light bg-surface-alt/60 shadow-card dark:border-border',
          isRevealStep ? 'p-5 md:p-8' : 'p-5 md:p-7',
        )}
      >
        <StepComponent />
      </div>

      <ConfirmActionModal
        isOpen={showRestart}
        onClose={() => setShowRestart(false)}
        onConfirm={() => {
          resetCreator();
          setShowRestart(false);
        }}
        title={shellCopy.restartModal.title}
        description={shellCopy.restartModal.description}
        confirmLabel={shellCopy.restartModal.confirmLabel}
        confirmVariant="danger"
      />
    </GuidedCreatorPageShell>
  );
}
