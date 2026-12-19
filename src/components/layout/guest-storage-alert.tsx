'use client';

import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { guestLocalStorageWarning } from '@/lib/guest-local';
import {
  GUEST_STORAGE_BLOCKED_MESSAGE,
  GUEST_TAB_BLOCKED_MESSAGE,
} from '@/lib/guest-local/backend';
import { GUEST_STORAGE_UNEXPECTED_MESSAGE } from '@/lib/guest-local/copy';

/** Surfaces on-device save warnings only when guest-local storage actually failed. */
export function GuestStorageAlert() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void guestLocalStorageWarning()
      .then((warning) => {
        if (!cancelled) setMessage(warning);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const text = err instanceof Error ? err.message : '';
        if (text === GUEST_TAB_BLOCKED_MESSAGE) {
          setMessage(GUEST_TAB_BLOCKED_MESSAGE);
          return;
        }
        if (text === GUEST_STORAGE_BLOCKED_MESSAGE) {
          setMessage(GUEST_STORAGE_BLOCKED_MESSAGE);
          return;
        }
        setMessage(GUEST_STORAGE_UNEXPECTED_MESSAGE);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!message) return null;

  return (
    <div className="px-4 pt-4">
      <Alert variant="warning">{message}</Alert>
    </div>
  );
}
