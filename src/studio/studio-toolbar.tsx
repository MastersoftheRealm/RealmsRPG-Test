'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { studioResetSample } from './studio-boot';
import { STUDIO_SAMPLE_NAME } from './studio-sample';

function variantHref(
  pathname: string,
  searchParams: URLSearchParams,
  key: 'v' | 'sbv',
  value: string,
) {
  const next = new URLSearchParams(searchParams.toString());
  if (value === 'current') {
    next.delete(key);
  } else {
    next.set(key, value);
  }
  const q = next.toString();
  return q ? `${pathname}?${q}` : pathname;
}

export default function StudioToolbar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [saveNotice, setSaveNotice] = useState(false);

  const onReset = useCallback(() => {
    studioResetSample();
  }, []);

  useEffect(() => {
    const onSave = () => setSaveNotice(true);
    window.addEventListener('studio-fake-save', onSave);
    return () => window.removeEventListener('studio-fake-save', onSave);
  }, []);

  const v = searchParams.get('v') ?? 'current';
  const sbv = searchParams.get('sbv') ?? 'current';

  return (
    <div
      className="sticky top-0 z-50 border-b border-border-light bg-surface px-4 py-3 text-sm text-text-primary"
      data-testid="studio-toolbar"
    >
      <p className="font-semibold">STUDIO FAKE</p>
      <p className="text-text-secondary">
        Fake: data, rules numbers (fallback constants), save (in-memory). Sample creature name:{' '}
        {STUDIO_SAMPLE_NAME}. Preview omits site header/footer (not production chrome).
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-text-secondary">Summary:</span>
        {(['current', 'a', 'b'] as const).map((value) => (
          <Link
            key={`v-${value}`}
            href={variantHref(pathname, searchParams, 'v', value)}
            className={
              v === value ? 'font-semibold underline' : 'underline-offset-2 hover:underline'
            }
          >
            {value === 'current' ? 'Current' : value.toUpperCase()}
          </Link>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-text-secondary">Stat block:</span>
        {(['current', 'a', 'b'] as const).map((value) => (
          <Link
            key={`sbv-${value}`}
            data-testid={`studio-sbv-link-${value}`}
            href={variantHref(pathname, searchParams, 'sbv', value)}
            className={
              sbv === value ? 'font-semibold underline' : 'underline-offset-2 hover:underline'
            }
          >
            {value === 'current' ? 'Current' : value.toUpperCase()}
          </Link>
        ))}
        <button
          type="button"
          id="studio-reset"
          className="ml-auto rounded-md border border-border-light bg-surface-alt px-3 py-1"
          onClick={onReset}
        >
          Reset sample (STUDIO)
        </button>
      </div>
      {saveNotice ? (
        <p className="mt-2 text-text-secondary" role="status" data-testid="studio-save-notice">
          STUDIO: nothing was saved
        </p>
      ) : null}
    </div>
  );
}
