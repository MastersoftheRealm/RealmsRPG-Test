'use client';

import { Suspense } from 'react';
import { LoadingState } from '@/components/ui';
import CreatureCreatorPage from '@/app/(main)/creature-creator/page';
import StudioBoot from '@/studio/studio-boot';
import StudioToolbar from '@/studio/studio-toolbar';
import StudioStatBlockSection from '@/studio/studio-stat-block-section';

function StudioCreatureCreatorInner() {
  return (
    <>
      <StudioBoot />
      <StudioToolbar />
      <StudioStatBlockSection />
      <CreatureCreatorPage />
    </>
  );
}

export default function StudioCreatureCreatorPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading studio..." padding="md" />}>
      <StudioCreatureCreatorInner />
    </Suspense>
  );
}
