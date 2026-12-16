'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent } from 'react';
import Image from 'next/image';
import { Camera, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/spinner';
import { RealmsImagePicker, ExpandableImage } from '@/components/patterns';
import { ImageUploadModal } from '@/components/patterns/chrome/image-upload-modal';
import type { Character } from '@/types';
import { isPortraitFallbackSrc, withPortraitCacheBust } from '@/lib/portrait';
import { fileFromCroppedBlob } from '@/lib/crop-image';
import { useEffectivePortrait } from '@/hooks/use-effective-portrait';
import { usePortraitFallbackUrl } from '@/hooks/use-portrait-fallback-url';
import { formatAbilityLabel } from '@/lib/constants/ability-effect-blurbs';
import { resolveArchetypeDisplayName } from '@/lib/game/archetype-display';
import type { AbilityName } from '@/types';
import { calculateXpToLevelUp } from '@/lib/game/formulas';
import {
  resolveSheetHeaderSpeciesLabel,
  isMixedSpeciesHeaderLine,
} from '@/lib/character/sheet-header-species-label';
import { ArchetypePathGuidance } from './archetype-path-identity';
import {
  CHARACTER_NAME_COUNTER_FROM,
  CHARACTER_NAME_MAX_LENGTH,
  CHARACTER_NAME_TRUNCATED_MESSAGE,
  clampCharacterNameInput,
  insertCharacterNameText,
} from '@/lib/character/character-name-limit';
import { sheetHeaderNameClamped } from './sheet-header-name';
import { sheetFieldDismissReturnsFocus } from './sheet-field-focus';
import { useCharacterSheetOptional } from './character-sheet-context';
import { whenSheetOwner } from './sheet-viewer-edits';

export function SheetHeaderIdentity({
  character,
  isEditMode,
  healthColor,
  onPortraitChange,
  onPortraitUrlChange,
  isUploadingPortrait = false,
  portraitRefreshKey = null,
  onNameChange,
  onExperienceChange,
  onEditArchetype,
  onEditSpecies,
}: {
  character: Character;
  isEditMode: boolean;
  healthColor: 'green' | 'orange' | 'red';
  onPortraitChange?: ((file: File) => void | Promise<void>) | undefined;
  onPortraitUrlChange?: ((url: string) => void | Promise<void>) | undefined;
  isUploadingPortrait?: boolean | undefined;
  portraitRefreshKey?: number | null | undefined;
  onNameChange?: ((name: string) => void) | undefined;
  onExperienceChange?: ((value: number) => void) | undefined;
  onEditArchetype?: (() => void) | undefined;
  onEditSpecies?: (() => void) | undefined;
}) {
  // State for editing character name
  const [isEditingName, setIsEditingName] = useState(false);
  const nameEditButtonRef = useRef<HTMLButtonElement>(null);
  const restoreNameFocusRef = useRef(false);
  const [nameInput, setNameInput] = useState(character.name || '');
  const [nameTruncated, setNameTruncated] = useState(false);
  const [nameExpanded, setNameExpanded] = useState(false);
  const [nameClamped, setNameClamped] = useState(false);
  const [measuredName, setMeasuredName] = useState(character.name);
  const nameRef = useRef<HTMLSpanElement>(null);
  if (character.name !== measuredName) {
    setMeasuredName(character.name);
    setNameExpanded(false);
    setNameClamped(false);
  }

  // State for editing XP
  const [isEditingXP, setIsEditingXP] = useState(false);
  const xpEditButtonRef = useRef<HTMLButtonElement>(null);
  const restoreXpFocusRef = useRef(false);
  const [xpInput, setXpInput] = useState(String(character.experience ?? 0));

  const xp = character.experience ?? 0;
  const level = character.level || 1;
  const canLevelUp = xp >= calculateXpToLevelUp(level);

  const sheet = useCharacterSheetOptional();
  const isOwner = sheet?.isOwner ?? true;
  const ownerNameChange = whenSheetOwner(isOwner, onNameChange);
  const ownerExperienceChange = whenSheetOwner(isOwner, onExperienceChange);
  const ownerPortraitChange = whenSheetOwner(isOwner, onPortraitChange);
  const ownerPortraitUrlChange = whenSheetOwner(isOwner, onPortraitUrlChange);
  const ownerEditArchetype = whenSheetOwner(isOwner, onEditArchetype);
  const ownerEditSpecies = whenSheetOwner(isOwner, onEditSpecies);

  // Handle XP submission
  const handleXPSubmit = () => {
    const value = parseInt(xpInput, 10);
    if (!isNaN(value) && value >= 0 && ownerExperienceChange) {
      ownerExperienceChange(value);
    }
    setIsEditingXP(false);
  };

  // Image upload modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showBankPicker, setShowBankPicker] = useState(false);

  // Handle portrait click - open the upload modal
  const handlePortraitClick = () => {
    if (!isEditMode || !ownerPortraitChange) return;
    setShowUploadModal(true);
  };

  // Handle cropped image from the modal - await upload so modal stays open until done
  const handleCroppedImage = async (blob: Blob) => {
    if (!ownerPortraitChange) return;
    const file = fileFromCroppedBlob(blob, 'portrait');
    await ownerPortraitChange(file);
  };

  const canChangePortrait = Boolean(isEditMode && ownerPortraitChange);
  const effectivePortrait = useEffectivePortrait(character.portrait);
  const portraitFallbackUrl = usePortraitFallbackUrl();
  const isFallbackPortrait = isPortraitFallbackSrc(effectivePortrait);
  const portraitSrc = withPortraitCacheBust(effectivePortrait, portraitRefreshKey);
  const portraitFrameClass = cn(
    'relative h-28 w-28 flex-shrink-0 overflow-hidden rounded-xl border-3 bg-image-matte shadow-lg md:h-36 md:w-36',
    healthColor === 'green' && 'border-success-400',
    healthColor === 'orange' && 'border-warning-400',
    healthColor === 'red' && 'border-danger-600',
    canChangePortrait && 'group cursor-pointer',
  );
  const portraitImage = (
    <>
      <Image
        key={`portrait-${character.portrait ?? ''}-${portraitRefreshKey ?? ''}`}
        src={portraitSrc}
        alt=""
        fill
        unoptimized
        priority
        className={cn('object-contain transition-opacity', isUploadingPortrait && 'opacity-50')}
        sizes="(max-width: 768px) 112px, 144px"
        onError={(e) => {
          (e.target as HTMLImageElement).src = portraitFallbackUrl;
        }}
      />
      {/* Upload overlay in edit mode — click opens ImageUploadModal, not ExpandableImage */}
      {canChangePortrait && (
        <div className="absolute inset-0 flex items-center justify-center bg-transparent transition-colors group-hover:bg-text-primary/40">
          <Camera
            className="h-8 w-8 text-text-on-dark opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden
          />
        </div>
      )}
      {isUploadingPortrait && (
        <div className="absolute inset-0 flex items-center justify-center bg-text-primary/30">
          <Spinner size="md" variant="white" />
        </div>
      )}
    </>
  );

  // Handle name editing
  useEffect(() => {
    const el = nameRef.current;
    if (!el || nameExpanded || isEditingName) return;
    const measure = () => {
      setNameClamped(sheetHeaderNameClamped(el.scrollHeight, el.clientHeight));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    const frame = requestAnimationFrame(measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [character.name, nameExpanded, nameClamped, isEditingName]);

  useLayoutEffect(() => {
    if (isEditingName || !restoreNameFocusRef.current) return;
    restoreNameFocusRef.current = false;
    nameEditButtonRef.current?.focus();
  }, [isEditingName]);

  useLayoutEffect(() => {
    if (isEditingXP || !restoreXpFocusRef.current) return;
    restoreXpFocusRef.current = false;
    xpEditButtonRef.current?.focus();
  }, [isEditingXP]);

  const handleNameSubmit = () => {
    const trimmed = nameInput.trim();
    if (trimmed && trimmed !== character.name && ownerNameChange) {
      ownerNameChange(trimmed);
    }
    setIsEditingName(false);
    setNameTruncated(false);
  };

  const handleNameInputChange = (raw: string) => {
    const next = clampCharacterNameInput(raw);
    setNameInput(next.value);
    if (next.truncated) setNameTruncated(true);
  };

  const handleNamePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text');
    if (!pasted) return;
    const field = event.currentTarget;
    const next = insertCharacterNameText(
      nameInput,
      pasted,
      field.selectionStart ?? nameInput.length,
      field.selectionEnd ?? nameInput.length,
    );
    if (!next.truncated) return;
    event.preventDefault();
    setNameInput(next.value);
    setNameTruncated(true);
  };

  const normalizedPowerAbility = character.pow_abil?.trim().toLowerCase();
  const normalizedMartialAbility = character.mart_abil?.trim().toLowerCase();
  const showPowerAbility = Boolean(character.pow_abil?.trim());
  const showMartialAbility =
    Boolean(character.mart_abil) && normalizedMartialAbility !== normalizedPowerAbility;

  const speciesLabel = resolveSheetHeaderSpeciesLabel(character);
  const isMixedSpecies = isMixedSpeciesHeaderLine(character);

  return (
    <>
      {/* Left: Portrait and Identity */}
      <div className="flex min-w-0 items-center gap-4">
        {/* Portrait — ExpandableImage in play view; edit mode click opens upload */}
        {canChangePortrait ? (
          <div
            role="button"
            tabIndex={0}
            className={portraitFrameClass}
            onClick={handlePortraitClick}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handlePortraitClick();
              }
            }}
            title="Click to change portrait"
            aria-label={`Change portrait for ${character.name}`}
          >
            {portraitImage}
          </div>
        ) : (
          <ExpandableImage
            src={portraitSrc}
            alt={character.name}
            disabled={isFallbackPortrait}
            isPlaceholder={isFallbackPortrait}
            className={portraitFrameClass}
          >
            {portraitImage}
          </ExpandableImage>
        )}

        {/* Character Identity - Clean unified format */}
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          {/* Editable Name - Always available with pencil icon */}
          {isEditingName && ownerNameChange ? (
            <div className="min-w-0">
              <input
                type="text"
                value={nameInput}
                maxLength={CHARACTER_NAME_MAX_LENGTH}
                onChange={(e) => handleNameInputChange(e.target.value)}
                onPaste={handleNamePaste}
                onBlur={handleNameSubmit}
                onKeyDown={(e) => {
                  if (!sheetFieldDismissReturnsFocus(e.key)) return;
                  e.preventDefault();
                  restoreNameFocusRef.current = true;
                  if (e.key === 'Enter') handleNameSubmit();
                  if (e.key === 'Escape') {
                    setNameInput(character.name || '');
                    setNameTruncated(false);
                    setIsEditingName(false);
                  }
                }}
                className="touch-tier-standard w-full min-w-0 rounded-lg border-2 border-primary-outline-border px-2 py-1 text-2xl font-bold text-text-primary focus:ring-2 focus:ring-primary-outline-border md:text-3xl"
                autoFocus
                aria-label="Character name"
                aria-describedby={
                  [
                    nameInput.length >= CHARACTER_NAME_COUNTER_FROM
                      ? 'sheet-character-name-count'
                      : null,
                    nameTruncated ? 'sheet-character-name-cutoff' : null,
                  ]
                    .filter(Boolean)
                    .join(' ') || undefined
                }
              />
              {nameInput.length >= CHARACTER_NAME_COUNTER_FROM ? (
                <p id="sheet-character-name-count" className="mt-1 text-sm text-text-muted">
                  <span className="sr-only">Character name, </span>
                  {nameInput.length} of {CHARACTER_NAME_MAX_LENGTH} characters
                </p>
              ) : null}
              {nameTruncated ? (
                <p
                  id="sheet-character-name-cutoff"
                  className="mt-1 text-sm text-warning-fg"
                  role="status"
                >
                  {CHARACTER_NAME_TRUNCATED_MESSAGE}
                </p>
              ) : null}
            </div>
          ) : (
            <h1 className="flex w-full min-w-0 items-start gap-2 text-2xl font-bold text-text-primary md:text-3xl">
              {nameClamped || nameExpanded ? (
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  aria-expanded={nameExpanded}
                  onClick={() => setNameExpanded((open) => !open)}
                >
                  <span
                    ref={nameRef}
                    className={cn('block break-normal', !nameExpanded && 'line-clamp-2')}
                  >
                    {character.name}
                  </span>
                </button>
              ) : (
                <span ref={nameRef} className="line-clamp-2 block min-w-0 flex-1 break-normal">
                  {character.name}
                </span>
              )}
              {ownerNameChange && isEditMode && (
                <button
                  ref={nameEditButtonRef}
                  type="button"
                  onClick={() => {
                    setNameInput(character.name || '');
                    setNameTruncated(false);
                    setIsEditingName(true);
                  }}
                  className="shrink-0 text-primary-fg transition-colors hover:scale-110 hover:text-primary-fg-hover"
                  title="Edit name"
                  aria-label="Edit name"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}
            </h1>
          )}

          {/* Level and Species — wrap as atomic groups (Level N | species line) */}
          <p className="min-w-0 text-base text-text-primary">
            <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-0">
              <span className="shrink-0 whitespace-nowrap">Level {character.level}</span>
              <span className="inline-flex max-w-full min-w-0 items-center gap-x-2 font-medium">
                <span className={cn('min-w-0 break-normal', isMixedSpecies && 'whitespace-nowrap')}>
                  {speciesLabel}
                </span>
                {ownerEditSpecies && (
                  <button
                    onClick={ownerEditSpecies}
                    className="shrink-0 text-primary-fg transition-colors hover:scale-110 hover:text-primary-fg-hover"
                    title="Edit species and ancestry"
                    aria-label="Edit species and ancestry"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                )}
              </span>
            </span>
          </p>

          {/* Archetype: name and abilities */}
          <div className="text-base text-text-primary">
            <p className="flex flex-wrap items-center gap-2">
              <span>
                {resolveArchetypeDisplayName(character) ||
                  (character.archetype?.type
                    ? character.archetype.type
                        .split('-')
                        .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
                        .join(' ')
                    : 'No Archetype')}
                {(showPowerAbility || showMartialAbility) && ': '}
                {showPowerAbility && normalizedPowerAbility && (
                  <span className="text-power-fg">
                    {formatAbilityLabel(normalizedPowerAbility as AbilityName)}
                  </span>
                )}
                {showPowerAbility && showMartialAbility && ' / '}
                {showMartialAbility && normalizedMartialAbility && (
                  <span className="text-martial-fg">
                    {formatAbilityLabel(normalizedMartialAbility as AbilityName)}
                  </span>
                )}
              </span>
              {ownerEditArchetype && (
                <button
                  onClick={ownerEditArchetype}
                  className="shrink-0 text-primary-fg transition-colors hover:scale-110 hover:text-primary-fg-hover"
                  title="Edit archetype and ability"
                  aria-label="Edit archetype and ability"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}
            </p>
            <ArchetypePathGuidance character={character} />
          </div>

          {/* XP Display - Always editable with pencil icon */}
          <div className="flex items-center gap-2 text-base text-text-primary">
            {isEditingXP && ownerExperienceChange ? (
              <div className="flex items-center gap-1">
                <span>XP:</span>
                <input
                  type="number"
                  value={xpInput}
                  onChange={(e) => setXpInput(e.target.value)}
                  onBlur={handleXPSubmit}
                  onKeyDown={(e) => {
                    if (!sheetFieldDismissReturnsFocus(e.key)) return;
                    e.preventDefault();
                    restoreXpFocusRef.current = true;
                    if (e.key === 'Enter') handleXPSubmit();
                    if (e.key === 'Escape') {
                      setXpInput(String(character.experience ?? 0));
                      setIsEditingXP(false);
                    }
                  }}
                  className="w-16 rounded border-2 border-primary-outline-border px-1 py-0 text-base focus:ring-2 focus:ring-primary-outline-border"
                  min={0}
                  autoFocus
                  aria-label="Experience points"
                />
              </div>
            ) : (
              <>
                <span>XP: {character.experience ?? 0}</span>
                {ownerExperienceChange && (
                  <button
                    ref={xpEditButtonRef}
                    type="button"
                    onClick={() => {
                      setXpInput(String(character.experience ?? 0));
                      setIsEditingXP(true);
                    }}
                    className="text-primary-fg transition-colors hover:scale-110 hover:text-primary-fg-hover"
                    title="Edit XP"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                )}
              </>
            )}
            {canLevelUp && (
              <span
                className="animate-pulse text-sm font-medium text-success-fg"
                title="Ready to level up!"
              >
                ⬆ Level up!
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Portrait Upload Modal */}
      <ImageUploadModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onConfirm={handleCroppedImage}
        onChooseFromLibrary={ownerPortraitUrlChange ? () => setShowBankPicker(true) : undefined}
        cropShape="rect"
        aspect={1}
        title="Upload Character Portrait"
      />
      {ownerPortraitUrlChange && (
        <RealmsImagePicker
          isOpen={showBankPicker}
          onClose={() => setShowBankPicker(false)}
          onSelect={({ image }) => {
            void ownerPortraitUrlChange(image.publicUrl);
          }}
          categories="portrait"
          allowAdminUpload={false}
          title="Choose Character Portrait"
          description="Pick species or creature art from the Realms Image Library."
        />
      )}
    </>
  );
}
