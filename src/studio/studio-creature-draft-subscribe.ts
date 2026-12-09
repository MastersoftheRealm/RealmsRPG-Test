import { CREATURE_CREATOR_CACHE_KEY } from '@/app/(main)/creature-creator/creature-creator-constants';
import { readNewCreatorDraftCache } from '@/lib/game/creator-cache';
import type { CreatureState } from '@/app/(main)/creature-creator/creature-creator-types';
import { rawRecordToCreatureState } from '@/app/(main)/creature-creator/creature-skill-utils';
import { buildStudioSampleCreatureState } from './studio-sample';

const STUDIO_CREATURE_DRAFT_EVENT = 'studio-creature-draft';

const SERVER_SNAPSHOT = buildStudioSampleCreatureState();

let clientSnapshot: CreatureState = SERVER_SNAPSHOT;
let clientSnapshotJson = JSON.stringify(clientSnapshot);

function readStudioCreatureDraftState(): CreatureState {
  if (typeof window === 'undefined') return SERVER_SNAPSHOT;
  const parsed = readNewCreatorDraftCache<{ creature?: CreatureState; timestamp?: number }>(
    CREATURE_CREATOR_CACHE_KEY,
  );
  if (parsed?.creature) {
    return rawRecordToCreatureState(parsed.creature as unknown as Record<string, unknown>);
  }
  return buildStudioSampleCreatureState();
}

export function getStudioCreatureDraftServerSnapshot(): CreatureState {
  return SERVER_SNAPSHOT;
}

export function getStudioCreatureDraftClientSnapshot(): CreatureState {
  const fresh = readStudioCreatureDraftState();
  const freshJson = JSON.stringify(fresh);
  if (freshJson !== clientSnapshotJson) {
    clientSnapshotJson = freshJson;
    clientSnapshot = fresh;
  }
  return clientSnapshot;
}

export function notifyStudioCreatureDraftChange(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(STUDIO_CREATURE_DRAFT_EVENT));
}

function cacheKeyMatches(key: string): boolean {
  return key.includes(CREATURE_CREATOR_CACHE_KEY);
}

/** Same-tab autosave uses sessionStorage.setItem; cross-tab uses storage events. */
export function installStudioCreatureDraftListeners(): () => void {
  if (typeof window === 'undefined') return () => {};

  const proto = Storage.prototype;
  const origSetItem = proto.setItem;
  proto.setItem = function studioPatchedSetItem(key: string, value: string) {
    origSetItem.call(this, key, value);
    if (cacheKeyMatches(key)) notifyStudioCreatureDraftChange();
  };

  return () => {
    proto.setItem = origSetItem;
  };
}

export function subscribeStudioCreatureDraft(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(STUDIO_CREATURE_DRAFT_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(STUDIO_CREATURE_DRAFT_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}