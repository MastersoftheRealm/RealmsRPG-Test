'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CreatureLibraryStatBlockRow } from '@/components/patterns/list/creature-library-stat-block-rows';
import { readNewCreatorDraftCache } from '@/lib/game/creator-cache';
import { CREATURE_CREATOR_CACHE_KEY } from '@/app/(main)/creature-creator/creature-creator-constants';
import type { CreatureState } from '@/app/(main)/creature-creator/creature-creator-types';
import { rawRecordToCreatureState } from '@/app/(main)/creature-creator/creature-skill-utils';
import {
  StudioCreatureStatBlockVariantA,
  StudioCreatureStatBlockVariantB,
} from './studio-creature-stat-block-variants';
import { buildStudioSampleCreatureState, creatureStateToLibraryCreature } from './studio-sample';

function readCachedCreature(): CreatureState {
  if (typeof window === 'undefined') return buildStudioSampleCreatureState();
  const parsed = readNewCreatorDraftCache<{ creature?: CreatureState; timestamp?: number }>(
    CREATURE_CREATOR_CACHE_KEY,
  );
  if (parsed?.creature) {
    return rawRecordToCreatureState(parsed.creature as unknown as Record<string, unknown>);
  }
  return buildStudioSampleCreatureState();
}

export default function StudioStatBlockSection() {
  const searchParams = useSearchParams();
  const sbv = searchParams.get('sbv') ?? 'current';
  const [creatureState, setCreatureState] = useState(buildStudioSampleCreatureState);

  useEffect(() => {
    const refresh = () => setCreatureState(readCachedCreature());
    refresh();
    const id = window.setInterval(refresh, 1000);
    return () => window.clearInterval(id);
  }, []);

  const libraryCreature = useMemo(
    () => creatureStateToLibraryCreature(creatureState),
    [creatureState],
  );

  return (
    <section
      className="border-b border-border-light bg-background px-4 py-4"
      data-testid="studio-stat-block-section"
    >
      <h2 className="mb-2 text-base font-semibold text-text-primary">
        Library CreatureStatBlock preview
      </h2>
      {sbv === 'a' ? <StudioCreatureStatBlockVariantA creature={libraryCreature} /> : null}
      {sbv === 'b' ? <StudioCreatureStatBlockVariantB creature={libraryCreature} /> : null}
      {sbv === 'current' || sbv === '' ? (
        <CreatureLibraryStatBlockRow
          creature={libraryCreature}
          showActions={false}
          expanded={false}
        />
      ) : null}
    </section>
  );
}
