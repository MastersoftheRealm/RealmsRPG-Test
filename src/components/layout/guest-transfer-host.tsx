'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { guestLocalGet } from '@/lib/guest-local';
import { isGuestTransferSuppressedPath } from '@/lib/safe-redirect';
import {
  characterUsesUntickedLocalDesigns,
  listGuestTransferItems,
  transferGuestItem,
  transferSelectedGuestItems,
  type GuestTransferItem,
  type GuestTransferItemResult,
} from '@/lib/guest-transfer';
import { GuestTransferModal } from './guest-transfer-modal';

const DISMISS_KEY_PREFIX = 'realms_guest_transfer_kept:';

export function GuestTransferHost() {
  const { user, initialized } = useAuth();
  const pathname = usePathname();
  const suppressTransfer = isGuestTransferSuppressedPath(pathname);
  const [items, setItems] = useState<GuestTransferItem[]>([]);
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Record<string, GuestTransferItemResult>>({});
  const [charactersById, setCharactersById] = useState<Record<string, unknown>>({});
  const [transferring, setTransferring] = useState(false);

  const dismissKey = user?.uid ? `${DISMISS_KEY_PREFIX}${user.uid}` : null;

  const refresh = useCallback(async () => {
    if (!user?.uid || suppressTransfer) {
      setItems([]);
      setOpen(false);
      return;
    }
    const listed = await listGuestTransferItems();
    setItems(listed);
    const nextCharacters: Record<string, unknown> = {};
    for (const item of listed) {
      if (item.kind !== 'character') continue;
      nextCharacters[item.id] = await guestLocalGet('character', item.id);
    }
    setCharactersById(nextCharacters);
    const dismissed =
      typeof sessionStorage !== 'undefined' && dismissKey
        ? sessionStorage.getItem(dismissKey) === '1'
        : false;
    setOpen(listed.length > 0 && !dismissed);
  }, [dismissKey, suppressTransfer, user?.uid]);

  useEffect(() => {
    if (!initialized) return;
    let cancelled = false;
    void (async () => {
      if (!user?.uid || suppressTransfer) {
        if (!cancelled) {
          setItems([]);
          setOpen(false);
        }
        return;
      }
      const listed = await listGuestTransferItems();
      if (cancelled) return;
      const nextCharacters: Record<string, unknown> = {};
      for (const item of listed) {
        if (item.kind !== 'character') continue;
        nextCharacters[item.id] = await guestLocalGet('character', item.id);
      }
      if (cancelled) return;
      const dismissed =
        typeof sessionStorage !== 'undefined' && dismissKey
          ? sessionStorage.getItem(dismissKey) === '1'
          : false;
      setItems(listed);
      setCharactersById(nextCharacters);
      setOpen(listed.length > 0 && !dismissed);
    })();
    return () => {
      cancelled = true;
    };
  }, [dismissKey, initialized, suppressTransfer, user?.uid]);

  const localDesignIds = useMemo(() => {
    return new Set(
      items
        .filter((item) => item.kind !== 'character' && item.kind !== 'encounter')
        .map((item) => item.id),
    );
  }, [items]);

  const dependencyHints = useMemo(() => {
    const hints = new Set<string>();
    for (const item of items) {
      if (item.kind !== 'character') continue;
      if (!selectedIds.has(item.id)) continue;
      if (characterUsesUntickedLocalDesigns(charactersById[item.id], selectedIds, localDesignIds)) {
        hints.add(item.id);
      }
    }
    return hints;
  }, [charactersById, items, localDesignIds, selectedIds]);

  const onToggle = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const onKeep = () => {
    if (dismissKey && typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(dismissKey, '1');
    }
    setOpen(false);
  };

  const applyResults = async (nextResults: GuestTransferItemResult[]) => {
    setResults((prev) => {
      const merged = { ...prev };
      for (const result of nextResults) merged[result.id] = result;
      return merged;
    });
    await refresh();
  };

  const onTransfer = async () => {
    setTransferring(true);
    try {
      const nextResults = await transferSelectedGuestItems(items, selectedIds);
      await applyResults(nextResults);
    } finally {
      setTransferring(false);
    }
  };

  const onRetry = async (id: string) => {
    const item = items.find((row) => row.id === id);
    if (!item) return;
    setTransferring(true);
    try {
      const result = await transferGuestItem(item);
      await applyResults([result]);
    } finally {
      setTransferring(false);
    }
  };

  if (suppressTransfer || !open || items.length === 0) return null;

  return (
    <GuestTransferModal
      isOpen={open}
      items={items}
      selectedIds={selectedIds}
      results={results}
      dependencyHints={dependencyHints}
      transferring={transferring}
      onToggle={onToggle}
      onTransfer={() => {
        void onTransfer();
      }}
      onKeep={onKeep}
      onRetry={(id) => {
        void onRetry(id);
      }}
    />
  );
}
