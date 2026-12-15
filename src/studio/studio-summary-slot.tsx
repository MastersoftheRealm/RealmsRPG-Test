'use client';

import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';

const VARIANT_A = 'STUDIO VARIANT A PLACEHOLDER';
const VARIANT_B = 'STUDIO VARIANT B PLACEHOLDER';

export function StudioSummarySlot({ children }: { children: ReactNode }) {
  const searchParams = useSearchParams();
  const variant = searchParams.get('v') ?? 'current';
  if (variant === 'current' || variant === '') {
    return <>{children}</>;
  }
  return (
    <>
      {variant === 'a' ? <p className="text-sm text-text-secondary">{VARIANT_A}</p> : null}
      {variant === 'b' ? <p className="text-sm text-text-secondary">{VARIANT_B}</p> : null}
      {children}
    </>
  );
}
