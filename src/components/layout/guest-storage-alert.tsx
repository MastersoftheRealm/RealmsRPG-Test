'use client';

import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { guestLocalStorageWarning } from '@/lib/guest-local';
import { GUEST_STORAGE_BLOCKED_MESSAGE } from '@/lib/guest-local/backend';

/** Surfaces the in-memory fallback when this browser blocks on-device saves. */
export function GuestStorageAlert() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void guestLocalStorageWarning()
      .then((warning) => {
        if (!cancelled) setMessage(warning);
      })
      .catch(() => {
        if (!cancelled) setMessage(GUEST_STORAGE_BLOCKED_MESSAGE);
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
