'use client';

import { useLayoutEffect, useEffect } from 'react';
import { CREATURE_CREATOR_CACHE_KEY } from '@/app/(main)/creature-creator/creature-creator-constants';
import { readNewCreatorDraftCache } from '@/lib/game/creator-cache';
import { useAuthStore } from '@/stores/auth-store';
import { STUDIO_FAKE_USER } from './studio-fake-user';
import { buildStudioSampleCreatureState } from './studio-sample';
import { installStudioFetch, resetStudioInMemorySaves } from './studio-fetch';
import {
  installStudioCreatureDraftListeners,
  notifyStudioCreatureDraftChange,
} from './studio-creature-draft-subscribe';

const STUDIO_SCOPED_NEW_CACHE_KEY = `${CREATURE_CREATOR_CACHE_KEY}::__new__`;

function writeSampleCache(): void {
  if (typeof window === 'undefined') return;
  const existing = readNewCreatorDraftCache<{ creature?: unknown; timestamp?: number }>(
    CREATURE_CREATOR_CACHE_KEY,
  );
  if (existing?.creature) return;

  const payload = {
    creature: buildStudioSampleCreatureState(),
    timestamp: Date.now(),
  };
  const raw = JSON.stringify(payload);
  try {
    window.sessionStorage.setItem(STUDIO_SCOPED_NEW_CACHE_KEY, raw);
    window.localStorage.setItem(STUDIO_SCOPED_NEW_CACHE_KEY, raw);
    window.localStorage.setItem(CREATURE_CREATOR_CACHE_KEY, raw);
  } catch {
    // private mode / quota
  }
}

function applyStudioFakeUser(): void {
  const store = useAuthStore.getState();
  store.setUser(STUDIO_FAKE_USER);
  store.setInitialized(true);
  store.setLoading(false);
}

export function studioResetSample(): void {
  if (typeof window === 'undefined') return;
  const payload = {
    creature: buildStudioSampleCreatureState(),
    timestamp: Date.now(),
  };
  const raw = JSON.stringify(payload);
  try {
    window.sessionStorage.setItem(STUDIO_SCOPED_NEW_CACHE_KEY, raw);
    window.localStorage.setItem(STUDIO_SCOPED_NEW_CACHE_KEY, raw);
    window.localStorage.setItem(CREATURE_CREATOR_CACHE_KEY, raw);
  } catch {
    // ignore
  }
  notifyStudioCreatureDraftChange();
  window.location.reload();
}

export default function StudioBoot() {
  useLayoutEffect(() => {
    resetStudioInMemorySaves();
    writeSampleCache();
    const uninstallFetch = installStudioFetch();
    const uninstallDraftListeners = installStudioCreatureDraftListeners();
    notifyStudioCreatureDraftChange();
    applyStudioFakeUser();
    return () => {
      uninstallFetch();
      uninstallDraftListeners();
    };
  }, []);

  useEffect(() => {
    applyStudioFakeUser();
    const afterAuth = window.setTimeout(applyStudioFakeUser, 0);
    return () => window.clearTimeout(afterAuth);
  }, []);

  return null;
}
