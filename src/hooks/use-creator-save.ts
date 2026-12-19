/**
 * useCreatorSave — Unified save state and handlers for all creators
 * ==================================================================
 * Single source of truth for save message, save target, saving state,
 * and save/publish flow. Used by power, technique, item, creature, and species creators.
 * Success/error feedback is shown via the global toast (fixed), not inline in the summary panel.
 */

'use client';

import { useState, useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui';
import { isLikelyNetworkFailure } from '@/lib/network-error';
import {
  CREATOR_DESCRIPTION_MAX_LENGTH,
  CREATOR_DESCRIPTION_TOO_LONG_MESSAGE,
  CREATOR_NAME_MAX_LENGTH,
  CREATOR_NAME_TOO_LONG_MESSAGE,
} from '@/lib/creator/creator-text-limits';
import { creatorLibrarySaveErrorMessage } from '@/lib/creator/creator-save-error';
import { creatorMissingNameMessage } from '@/lib/creator/creator-missing-name-message';
import {
  creatorCanSaveMyLibraryCopy,
  creatorPrivateReplaceOffersSaveAsCopy,
} from '@/lib/creator/creator-save-as-copy';
import {
  decidePrivateLibraryNameSave,
  libraryItemId,
  officialLibraryItemId,
  readPrivateLibraryNameMatches,
} from '@/lib/creator/private-library-name-save';
import {
  saveToLibrary,
  saveToOfficialLibrary,
  findLibraryItemsByName,
  findOfficialLibraryItemByName,
} from '@/services/library-service';
import { officialLibraryKeys } from '@/hooks/use-official-library';
import { invalidateUserLibraryAfterMutation } from '@/hooks/use-user-library';
import { useAuthStore } from '@/stores/auth-store';
import { isGuestLocalId } from '@/lib/guest-local/ids';
import { findGuestLibraryItemsByName, saveGuestLibraryDesign } from '@/lib/guest-local';
import { GUEST_LOCAL_SAVE_TOAST } from '@/lib/guest-local/copy';
import { useAdmin } from '@/hooks/use-admin';
import {
  isOfficialSaveTarget,
  resolveCreatorSaveTargetFromItem,
  saveTargetToCatalogListing,
  type CreatorSaveTarget,
} from '@/lib/library/catalog-listing';
import {
  CREATOR_EMPTY_OVERWRITE_TITLE,
  creatorEmptyOverwriteDescription,
  creatorPayloadWouldHollowExistingRow,
} from '@/lib/creator/creator-empty-overwrite';

export type CreatorLibraryType =
  | 'powers'
  | 'techniques'
  | 'empowered-techniques'
  | 'items'
  | 'creatures'
  | 'species';

export interface CreatorSavePayload {
  name: string;
  data: Record<string, unknown>;
}

export interface UseCreatorSaveOptions {
  type: CreatorLibraryType;
  /** Returns current name and payload for save. Called at save time. */
  getPayload: () => CreatorSavePayload;
  /** Require confirmation modal before saving to public or admin library */
  requirePublishConfirm?: boolean | undefined;
  publishConfirmTitle?: string | undefined;
  /** Receives name and whether an official row with that name already exists (override case). */
  publishConfirmDescription?:
    | ((name: string, opts: { existingInPublic: boolean }) => string)
    | undefined;
  /** Called after successful save (e.g. reset form). Optional. */
  onSaveSuccess?: (() => void) | undefined;
  /** Success message for private save. Default: "Saved successfully!" */
  successMessage?: string | undefined;
  /** Success message for public save. Default: "Saved to Realms Library!" */
  publicSuccessMessage?: string | undefined;
  /** Success message for admin-library save. */
  adminSuccessMessage?: string | undefined;
  /** Called after a successful save, before the success toast clears. */
  onSaveCommitted?: (() => void) | undefined;
  /** When loading ?edit= of an official row, start on Public/Admin library. */
  initialSaveTarget?: CreatorSaveTarget | undefined;
  /** Defaults to `isAdmin` from session; false forces My Library after loading official rows. */
  canSaveToOfficial?: boolean | undefined;
  /** User-library id from ?edit=, so a same-name save updates that row. */
  editingId?: string | null | undefined;
}

export interface UseCreatorSaveReturn {
  /** Network/server unreachable during save; show CloudSyncOfflineBanner. */
  saveSyncBlocked: boolean;
  saveMessage: { type: 'success' | 'error'; text: string } | null;
  setSaveMessage: (msg: { type: 'success' | 'error'; text: string } | null) => void;
  saveTarget: CreatorSaveTarget;
  setSaveTarget: (target: CreatorSaveTarget) => void;
  applyLoadedLibraryItem: (item: unknown) => void;
  /** Drop the open row id after Reset, so the next same-name save asks first. */
  forgetLoadedLibraryItem: () => void;
  saving: boolean;
  publishConfirmLabel: string;
  handleSave: () => Promise<void>;
  /** Inserts a new My library row; only when a user-library row is open. */
  handleSaveAsCopy: () => Promise<void>;
  confirmSaveAsCopy: () => Promise<void>;
  canSaveAsCopy: boolean;
  offerSaveAsCopyOnConfirm: boolean;
  showPublishConfirm: boolean;
  setShowPublishConfirm: (show: boolean) => void;
  /** Call when user confirms publish in modal */
  confirmPublish: () => Promise<void>;
  publishConfirmTitle: string;
  publishConfirmDescription:
    | ((name: string, opts: { existingInPublic: boolean }) => string)
    | undefined;
  /** True when publishing would replace an existing official item with the same name. */
  publishExistingInPublic: boolean;
  showEmptyOverwriteConfirm: boolean;
  setShowEmptyOverwriteConfirm: (show: boolean) => void;
  confirmEmptyOverwrite: () => Promise<void>;
  emptyOverwriteTitle: string;
  emptyOverwriteDescription: string;
}

const DEFAULT_SUCCESS = 'Saved successfully!';
const DEFAULT_PUBLIC_SUCCESS = 'Saved to Realms Library!';
const DEFAULT_ADMIN_SUCCESS = 'Saved to Admin library!';

function adminPublishDescription(name: string, existing: boolean): string {
  return existing
    ? `Replace “${name}” in the Admin library? It stays hidden from player catalogs.`
    : `Save “${name}” to the Admin library? Players will not see it in Libraries or pickers; it can still appear on published creatures that use it.`;
}

const EMPTY_OVERWRITE_CONTENT_LABEL: Record<CreatorLibraryType, string> = {
  powers: 'power',
  techniques: 'technique',
  'empowered-techniques': 'empowered technique',
  items: 'item',
  creatures: 'creature',
  species: 'species',
};

type PendingSave = {
  target: CreatorSaveTarget;
  existingId?: string | undefined;
  asCopy?: boolean | undefined;
};

function saveUpdatesExistingRow(
  target: CreatorSaveTarget,
  existingId: string | undefined,
  loadedLibraryId: string | null,
  loadedOfficialId: string | null,
): boolean {
  if (existingId?.trim()) return true;
  if (isOfficialSaveTarget(target) && loadedOfficialId?.trim()) return true;
  if (!isOfficialSaveTarget(target) && loadedLibraryId?.trim()) return true;
  return false;
}

export function useCreatorSave(options: UseCreatorSaveOptions): UseCreatorSaveReturn {
  const {
    type,
    getPayload,
    requirePublishConfirm = true,
    publishConfirmTitle = 'Publish to Realms Library',
    publishConfirmDescription,
    onSaveSuccess,
    onSaveCommitted,
    successMessage = DEFAULT_SUCCESS,
    publicSuccessMessage = DEFAULT_PUBLIC_SUCCESS,
    adminSuccessMessage = DEFAULT_ADMIN_SUCCESS,
    initialSaveTarget = 'private',
    editingId = null,
    canSaveToOfficial: canSaveToOfficialOption,
  } = options;

  const { isAdmin } = useAdmin();
  const canSaveToOfficial = canSaveToOfficialOption ?? isAdmin;
  const { user } = useAuthStore();

  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [saveSyncBlocked, setSaveSyncBlocked] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!saveMessage || saveMessage.type !== 'success') return;
    showToast(saveMessage.text, 'success');
  }, [saveMessage, showToast]);
  const [saveTarget, setSaveTarget] = useState<CreatorSaveTarget>(initialSaveTarget);
  const [saving, setSaving] = useState(false);
  const [showPublishConfirm, setShowPublishConfirmState] = useState(false);
  const [publishExistingId, setPublishExistingId] = useState<string | null>(null);
  const [replaceMatchCount, setReplaceMatchCount] = useState(1);
  const [pendingSave, setPendingSave] = useState<PendingSave | null>(null);
  const [showEmptyOverwriteConfirm, setShowEmptyOverwriteConfirmState] = useState(false);
  const [loadedLibraryId, setLoadedLibraryId] = useState<string | null>(
    isOfficialSaveTarget(initialSaveTarget) ? null : editingId?.trim() || null,
  );
  const [loadedOfficialId, setLoadedOfficialId] = useState<string | null>(() => {
    if (isOfficialSaveTarget(initialSaveTarget) && editingId?.trim()) {
      return editingId.trim();
    }
    return null;
  });
  const [loadedOfficialDraftRevision, setLoadedOfficialDraftRevision] = useState<number | null>(
    null,
  );

  // Creature/species stay mounted when ?edit= is cleared; sync row ids without a save.
  useEffect(() => {
    const trimmed = editingId?.trim() || null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mirror URL edit param into save targets
    setSaveTarget(initialSaveTarget);
    if (isOfficialSaveTarget(initialSaveTarget)) {
      setLoadedOfficialId(trimmed);
      setLoadedLibraryId(null);
      return;
    }
    setLoadedLibraryId(trimmed);
    setLoadedOfficialId(null);
  }, [editingId, initialSaveTarget]);

  const setShowPublishConfirm = useCallback((show: boolean) => {
    setShowPublishConfirmState(show);
    if (!show) setPublishExistingId(null);
  }, []);

  const applyLoadedLibraryItem = useCallback(
    (item: unknown) => {
      setSaveTarget(resolveCreatorSaveTargetFromItem(item, { canSaveToOfficial }));
      setLoadedLibraryId(libraryItemId(item));
      setLoadedOfficialId(officialLibraryItemId(item));
      const draft =
        item && typeof item === 'object' && '_draft' in item
          ? (item as { _draft?: { revision?: number } })._draft
          : undefined;
      setLoadedOfficialDraftRevision(typeof draft?.revision === 'number' ? draft.revision : null);
    },
    [canSaveToOfficial],
  );

  const forgetLoadedLibraryItem = useCallback(() => {
    setLoadedLibraryId(null);
    setLoadedOfficialId(null);
    setLoadedOfficialDraftRevision(null);
  }, []);

  const setShowEmptyOverwriteConfirm = useCallback((show: boolean) => {
    setShowEmptyOverwriteConfirmState(show);
    if (!show) setPendingSave(null);
  }, []);

  const executeSave = useCallback(
    async (target: CreatorSaveTarget, existingId?: string, options?: { asCopy?: boolean }) => {
      const asCopy = options?.asCopy === true;
      const { name, data } = getPayload();
      const trimmedName = name.trim();
      if (trimmedName.length > CREATOR_NAME_MAX_LENGTH) {
        setSaveMessage({ type: 'error', text: CREATOR_NAME_TOO_LONG_MESSAGE });
        return;
      }
      const description = typeof data.description === 'string' ? data.description : '';
      if (description.length > CREATOR_DESCRIPTION_MAX_LENGTH) {
        setSaveMessage({ type: 'error', text: CREATOR_DESCRIPTION_TOO_LONG_MESSAGE });
        return;
      }
      const payload = { ...data, createdAt: new Date().toISOString(), updatedAt: new Date() };
      setSaving(true);
      setSaveMessage(null);
      setSaveSyncBlocked(false);
      try {
        if (isOfficialSaveTarget(target)) {
          const listing = saveTargetToCatalogListing(target);
          await saveToOfficialLibrary(type, payload, {
            ...(existingId ? { existingId } : {}),
            ...(listing ? { catalogListing: listing } : {}),
            ...(existingId ? { expectedRevision: loadedOfficialDraftRevision } : {}),
          });
          await queryClient.invalidateQueries({
            queryKey: officialLibraryKeys.all,
            refetchType: 'all',
          });
          await queryClient.invalidateQueries({
            queryKey: officialLibraryKeys.counts,
            refetchType: 'all',
          });
          if (type === 'species') {
            await queryClient.invalidateQueries({ queryKey: ['codex'], refetchType: 'all' });
          }
          setSaveMessage({
            type: 'success',
            text: target === 'admin' ? adminSuccessMessage : publicSuccessMessage,
          });
        } else {
          const saveLocally =
            !user || isGuestLocalId(existingId) || isGuestLocalId(loadedLibraryId);
          const savedId = saveLocally
            ? await saveGuestLibraryDesign(
                type,
                { ...payload, name: trimmedName },
                asCopy ? undefined : existingId,
              )
            : await saveToLibrary(type, payload, existingId ? { existingId } : undefined);
          setLoadedLibraryId(savedId);
          const uid = user?.uid || (saveLocally ? 'guest' : '');
          if (uid) {
            await invalidateUserLibraryAfterMutation(queryClient, type, uid);
          }
          setSaveMessage({
            type: 'success',
            text: saveLocally ? GUEST_LOCAL_SAVE_TOAST : successMessage,
          });
        }
        if (!asCopy && onSaveSuccess) {
          forgetLoadedLibraryItem();
          onSaveSuccess();
        }
        setTimeout(() => {
          setSaveMessage(null);
        }, 2000);
        onSaveCommitted?.();
        setSaveSyncBlocked(false);
      } catch (err) {
        if (isLikelyNetworkFailure(err)) {
          setSaveSyncBlocked(true);
          setSaveMessage(null);
        } else {
          setSaveSyncBlocked(false);
          setSaveMessage({
            type: 'error',
            text: creatorLibrarySaveErrorMessage(err, {
              updatingExisting: !isOfficialSaveTarget(target) && Boolean(existingId),
            }),
          });
        }
      } finally {
        setSaving(false);
      }
    },
    [
      type,
      getPayload,
      successMessage,
      publicSuccessMessage,
      adminSuccessMessage,
      onSaveSuccess,
      onSaveCommitted,
      queryClient,
      user,
      forgetLoadedLibraryItem,
      loadedOfficialDraftRevision,
      loadedLibraryId,
    ],
  );

  const runSaveWithHollowGuard = useCallback(
    async (target: CreatorSaveTarget, existingId?: string, options?: { asCopy?: boolean }) => {
      const { data } = getPayload();
      const updatesExisting = saveUpdatesExistingRow(
        target,
        existingId,
        loadedLibraryId,
        loadedOfficialId,
      );
      if (updatesExisting && creatorPayloadWouldHollowExistingRow(type, data)) {
        setPendingSave({ target, existingId, asCopy: options?.asCopy });
        setShowEmptyOverwriteConfirmState(true);
        return;
      }
      await executeSave(target, existingId, options);
    },
    [executeSave, getPayload, loadedLibraryId, loadedOfficialId, type],
  );

  const confirmEmptyOverwrite = useCallback(async () => {
    const next = pendingSave;
    setShowEmptyOverwriteConfirm(false);
    if (!next) return;
    await executeSave(next.target, next.existingId, next.asCopy ? { asCopy: true } : undefined);
  }, [executeSave, pendingSave, setShowEmptyOverwriteConfirm]);

  const handleSave = useCallback(async () => {
    const { name } = getPayload();
    if (!name?.trim()) {
      setSaveMessage({
        type: 'error',
        text: creatorMissingNameMessage(type),
      });
      return;
    }
    const trimmedName = name.trim();
    if (isOfficialSaveTarget(saveTarget) && requirePublishConfirm) {
      const openOfficialId = loadedOfficialId?.trim() || null;
      if (openOfficialId) {
        setPublishExistingId(openOfficialId);
        setShowPublishConfirmState(true);
        return;
      }
      const existing = await findOfficialLibraryItemByName(type, trimmedName, {
        includeUnlisted: true,
      });
      setPublishExistingId(existing?.id ?? null);
      setShowPublishConfirmState(true);
      return;
    }
    if (!isOfficialSaveTarget(saveTarget)) {
      const lookup = await readPrivateLibraryNameMatches(async () => {
        const local = await findGuestLibraryItemsByName(type, trimmedName);
        if (!user) return local;
        const cloud = await findLibraryItemsByName(type, trimmedName);
        return local.length > 0 ? [...local, ...cloud] : cloud;
      });
      if ('networkFailure' in lookup) {
        setSaveSyncBlocked(true);
        setSaveMessage(null);
        return;
      }
      if ('errorText' in lookup) {
        setSaveSyncBlocked(false);
        setSaveMessage({ type: 'error', text: lookup.errorText });
        return;
      }
      const decision = decidePrivateLibraryNameSave(lookup.ids, loadedLibraryId);
      if (decision.kind === 'confirm-replace') {
        setPublishExistingId(decision.id);
        setReplaceMatchCount(decision.matchCount);
        setShowPublishConfirmState(true);
        return;
      }
      await runSaveWithHollowGuard(
        saveTarget,
        decision.kind === 'update' ? decision.id : undefined,
      );
      return;
    }
    await runSaveWithHollowGuard(saveTarget, loadedOfficialId ?? undefined);
  }, [
    getPayload,
    type,
    saveTarget,
    requirePublishConfirm,
    runSaveWithHollowGuard,
    loadedLibraryId,
    loadedOfficialId,
    user,
  ]);

  const confirmPublish = useCallback(async () => {
    const existingId = publishExistingId;
    const target = saveTarget;
    setShowPublishConfirm(false);
    await runSaveWithHollowGuard(target, existingId ?? undefined);
  }, [runSaveWithHollowGuard, publishExistingId, saveTarget, setShowPublishConfirm]);

  const confirmSaveAsCopy = useCallback(async () => {
    const target = saveTarget;
    setShowPublishConfirm(false);
    await executeSave(target, undefined, { asCopy: true });
  }, [executeSave, saveTarget, setShowPublishConfirm]);

  const handleSaveAsCopy = useCallback(async () => {
    const { name } = getPayload();
    if (!name?.trim()) {
      setSaveMessage({
        type: 'error',
        text: creatorMissingNameMessage(type),
      });
      return;
    }
    if (!creatorCanSaveMyLibraryCopy(saveTarget, loadedLibraryId)) return;
    await executeSave(saveTarget, undefined, { asCopy: true });
  }, [getPayload, type, saveTarget, loadedLibraryId, executeSave]);

  const wrappedPublishDescription = useCallback(
    (itemName: string, opts: { existingInPublic: boolean }) => {
      if (saveTarget === 'private') {
        if (replaceMatchCount > 1) {
          return `More than one item in My library is named “${itemName}”. Replace one of them? The others stay as they are.`;
        }
        return `Replace “${itemName}” in My library? The older item will be overwritten.`;
      }
      if (saveTarget === 'admin') return adminPublishDescription(itemName, opts.existingInPublic);
      return (
        publishConfirmDescription?.(itemName, opts) ??
        (opts.existingInPublic
          ? `Replace the existing Realms Library entry named “${itemName}”?`
          : `Publish “${itemName}” to the Realms Library? All users will be able to see and use it.`)
      );
    },
    [publishConfirmDescription, replaceMatchCount, saveTarget],
  );

  const offerSaveAsCopyOnConfirm = creatorPrivateReplaceOffersSaveAsCopy(
    saveTarget,
    Boolean(publishExistingId),
  );

  return {
    saveSyncBlocked,
    saveMessage,
    setSaveMessage,
    saveTarget,
    setSaveTarget,
    applyLoadedLibraryItem,
    forgetLoadedLibraryItem,
    saving,
    handleSave,
    handleSaveAsCopy,
    confirmSaveAsCopy,
    canSaveAsCopy: creatorCanSaveMyLibraryCopy(saveTarget, loadedLibraryId),
    offerSaveAsCopyOnConfirm,
    showPublishConfirm,
    setShowPublishConfirm,
    confirmPublish,
    publishConfirmTitle:
      saveTarget === 'admin'
        ? 'Save to Admin library'
        : saveTarget === 'private'
          ? 'Replace item in My library'
          : publishConfirmTitle,
    publishConfirmLabel: saveTarget === 'private' ? 'Replace' : 'Publish',
    publishConfirmDescription: wrappedPublishDescription,
    publishExistingInPublic: !!publishExistingId,
    showEmptyOverwriteConfirm,
    setShowEmptyOverwriteConfirm,
    confirmEmptyOverwrite,
    emptyOverwriteTitle: CREATOR_EMPTY_OVERWRITE_TITLE,
    emptyOverwriteDescription: creatorEmptyOverwriteDescription(
      EMPTY_OVERWRITE_CONTENT_LABEL[type],
    ),
  };
}
