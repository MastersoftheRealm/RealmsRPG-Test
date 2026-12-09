'use client';

import { CreatureLibraryStatBlockRow } from '@/components/patterns/list/creature-library-stat-block-rows';
import type { LibraryCreature } from '@/types/library';
import { cn } from '@/lib/utils/cn';

type VariantProps = { creature: LibraryCreature };

const EXPANDED_ROW = {
  showActions: false as const,
  expanded: true as const,
};

/** Full expanded CreatureStatBlock — variant A: centered narrow column, softer panel chrome. */
export function StudioCreatureStatBlockVariantA({ creature }: VariantProps) {
  return (
    <div data-testid="studio-stat-block-variant-a">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
        STUDIO VARIANT A
      </p>
      <div
        className={cn(
          'mx-auto max-w-3xl rounded-xl bg-surface-alt p-3',
          '[&_h3]:text-center',
          '[&_.grid]:justify-items-center',
        )}
      >
        <CreatureLibraryStatBlockRow creature={creature} {...EXPANDED_ROW} />
      </div>
    </div>
  );
}

/** Full expanded CreatureStatBlock — variant B: full-width framed card, header stats row stays grid. */
export function StudioCreatureStatBlockVariantB({ creature }: VariantProps) {
  return (
    <div data-testid="studio-stat-block-variant-b">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
        STUDIO VARIANT B
      </p>
      <div
        className={cn(
          'rounded-xl border-2 border-primary-subtle-border bg-surface p-2 shadow-md',
          '[&>div]:border-0',
        )}
      >
        <CreatureLibraryStatBlockRow creature={creature} {...EXPANDED_ROW} />
      </div>
    </div>
  );
}

/** Current reference: full library-expanded stat block (open by default). */
export function StudioCreatureStatBlockCurrent({ creature }: VariantProps) {
  return (
    <div data-testid="studio-stat-block-current">
      <CreatureLibraryStatBlockRow creature={creature} {...EXPANDED_ROW} />
    </div>
  );
}