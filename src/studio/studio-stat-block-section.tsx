'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  StudioCreatureStatBlockCurrent,
  StudioCreatureStatBlockVariantA,
  StudioCreatureStatBlockVariantB,
} from './studio-creature-stat-block-variants';
import { creatureStateToLibraryCreature } from './studio-sample';
import {
  getStudioCreatureDraftClientSnapshot,
  getStudioCreatureDraftServerSnapshot,
  subscribeStudioCreatureDraft,
} from './studio-creature-draft-subscribe';

export default function StudioStatBlockSection() {
  const searchParams = useSearchParams();
  const sbv = searchParams.get('sbv') ?? 'current';
  const creatureState = useSyncExternalStore(
    subscribeStudioCreatureDraft,
    getStudioCreatureDraftClientSnapshot,
    getStudioCreatureDraftServerSnapshot,
  );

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
        <StudioCreatureStatBlockCurrent creature={libraryCreature} />
      ) : null}
    </section>
  );
}