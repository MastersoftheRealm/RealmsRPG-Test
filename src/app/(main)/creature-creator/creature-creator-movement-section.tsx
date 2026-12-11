'use client';

import { Checkbox } from '@/components/ui';
import { CollapsibleSection } from '@/components/creator';
import { DecrementButton, IncrementButton, InfoTippy } from '@/components/patterns';
import { CREATOR_ALLOCATION_TILE_CLASS } from '@/components/patterns/stat-tiles/ability-defense-stat-model';
import type { CreatureFeat as CodexCreatureFeat } from '@/hooks';
import {
  formatMovementPointCost,
  formatMovementSpeed,
  movementAfterBuiltInMode,
  movementAfterWalkLevel,
  movementCheckboxFeats,
  movementModeCap,
  movementModeDescription,
  movementModeStepperLabel,
  movementModesInCatalog,
  movementPlainToggleFeats,
  movementSectionPointTotal,
  movementTravelSpeedCreatorDisplay,
  readBuiltInMovementLevel,
  readWalkLevel,
  toggleMovementFeat,
  walkLevelCap,
} from './creature-movement';
import type { CreatureState } from './creature-creator-types';

const ACTIVE_MODE_STEPPER_MIN = 1;

function LevelStepper({
  label,
  value,
  min,
  max,
  speedText,
  stepsText,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  /** Derived speed (or jump distance) the buttons sit around. */
  speedText: string;
  /** Step count the buttons actually change. Omitted when it is the same number. */
  stepsText?: string | undefined;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <div className="flex items-center justify-center gap-1">
        <DecrementButton
          size="sm"
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          title={`Decrease ${label}`}
        />
        <span className="min-w-[2rem] text-center text-lg font-bold text-text-primary tabular-nums">
          {speedText}
        </span>
        <IncrementButton
          size="sm"
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          title={`Increase ${label}`}
        />
      </div>
      {stepsText ? (
        <span className="text-[10px] leading-none font-medium text-text-muted tabular-nums">
          {stepsText} {Math.abs(Number(stepsText)) === 1 ? 'step' : 'steps'}
        </span>
      ) : null}
    </div>
  );
}

function sectionPointPill(pointTotal: number) {
  if (pointTotal === 0) return null;
  const signed = `${pointTotal > 0 ? '+' : ''}${formatMovementPointCost(pointTotal)}`;
  return (
    <span className="pointer-events-none inline-flex items-baseline gap-1">
      <span className="inline-flex items-center rounded-full border border-border-light bg-surface-alt px-2 py-0.5 text-xs font-medium text-text-primary tabular-nums">
        {signed}
      </span>
      <span className="text-xs font-medium text-text-muted">pts</span>
    </span>
  );
}

function ModeControlBox({
  label,
  walkSpeed,
  level,
  max,
  kind,
  stepperText,
  tooltip,
  onChange,
}: {
  label: string;
  walkSpeed: number;
  level: number;
  max: number;
  kind: 'fly' | 'swim' | 'burrow' | 'jump';
  stepperText: string;
  tooltip: string;
  onChange: (next: number) => void;
}) {
  if (level === 0) return null;
  const displayValue =
    kind === 'jump'
      ? String(level)
      : formatMovementSpeed(movementTravelSpeedCreatorDisplay(walkSpeed, level));
  return (
    <div className={CREATOR_ALLOCATION_TILE_CLASS}>
      <div className="flex items-center justify-center gap-0.5">
        <span className="text-center text-xs font-semibold tracking-wide text-text-secondary uppercase">
          {label}
        </span>
        {tooltip ? <InfoTippy content={tooltip} label={`${label} description`} /> : null}
      </div>
      <LevelStepper
        label={label}
        value={level}
        min={ACTIVE_MODE_STEPPER_MIN}
        max={max}
        speedText={displayValue}
        stepsText={kind === 'jump' ? undefined : stepperText}
        onChange={(next) => onChange(Math.max(ACTIVE_MODE_STEPPER_MIN, Math.min(max, next)))}
      />
    </div>
  );
}

function MovementSectionToggle({
  feat,
  checked,
  onChange,
}: {
  feat: CodexCreatureFeat;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const description = feat.description?.trim();
  return (
    <div className="flex max-w-full min-w-0 items-center gap-0.5">
      <Checkbox
        checked={checked}
        label={feat.name}
        onChange={(event) => onChange(event.target.checked)}
      />
      {description ? <InfoTippy content={description} label={`${feat.name} description`} /> : null}
    </div>
  );
}

export function CreatureCreatorMovementSection({
  creature,
  walkSpeed,
  catalog,
  updateCreature,
}: {
  creature: CreatureState;
  walkSpeed: number;
  catalog: readonly CodexCreatureFeat[];
  updateCreature: (updates: Partial<CreatureState>) => void;
}) {
  const walk = readWalkLevel(creature.movementTypes);
  const caps = walkLevelCap(catalog);
  const pointTotal = movementSectionPointTotal(creature, catalog);
  const movementModes = movementModesInCatalog(catalog);
  const plainToggles = movementPlainToggleFeats(catalog);
  const checkboxToggles = movementCheckboxFeats(catalog);

  return (
    <CollapsibleSection
      title="Movement"
      subtitle="Walk speed and travel modes"
      titleAddon={sectionPointPill(pointTotal)}
    >
      <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <div className={CREATOR_ALLOCATION_TILE_CLASS}>
          <span className="text-center text-xs font-semibold tracking-wide text-text-secondary uppercase">
            Speed
          </span>
          <LevelStepper
            label="Speed"
            value={walk}
            min={-caps.down}
            max={caps.up}
            speedText={formatMovementSpeed(walkSpeed)}
            stepsText={walk > 0 ? `+${walk}` : String(walk)}
            onChange={(next) => updateCreature(movementAfterWalkLevel(creature, next, catalog))}
          />
        </div>
        {movementModes.map((mode) => {
          const level = readBuiltInMovementLevel(creature.movementTypes, mode.kind);
          const max = movementModeCap(catalog, mode.kind);
          const tooltip = movementModeDescription(catalog, mode.baseId, level, mode.knownIds);
          return (
            <ModeControlBox
              key={mode.kind}
              label={mode.speedLabel}
              kind={mode.kind}
              walkSpeed={walkSpeed}
              level={level}
              max={max}
              stepperText={movementModeStepperLabel(catalog, mode.baseId, level)}
              tooltip={tooltip}
              onChange={(next) =>
                updateCreature(movementAfterBuiltInMode(creature, mode.kind, next, catalog))
              }
            />
          );
        })}
      </div>
      {(movementModes.length > 0 || plainToggles.length > 0 || checkboxToggles.length > 0) && (
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          {movementModes.map((mode) => {
            const level = readBuiltInMovementLevel(creature.movementTypes, mode.kind);
            return (
              <div key={mode.kind} className="flex min-w-0 items-center gap-2">
                <Checkbox
                  checked={level > 0}
                  label={mode.label}
                  onChange={(event) =>
                    updateCreature(
                      movementAfterBuiltInMode(
                        creature,
                        mode.kind,
                        event.target.checked ? 1 : 0,
                        catalog,
                      ),
                    )
                  }
                />
              </div>
            );
          })}
          {plainToggles.map((feat) => {
            const on = creature.feats.some((row) => String(row.id) === String(feat.id));
            return (
              <MovementSectionToggle
                key={feat.id}
                feat={feat}
                checked={on}
                onChange={(next) =>
                  updateCreature({
                    feats: toggleMovementFeat(creature, feat, next),
                  })
                }
              />
            );
          })}
          {checkboxToggles.map((feat) => {
            const on = creature.feats.some((row) => String(row.id) === String(feat.id));
            return (
              <MovementSectionToggle
                key={feat.id}
                feat={feat}
                checked={on}
                onChange={(next) =>
                  updateCreature({
                    feats: toggleMovementFeat(creature, feat, next),
                  })
                }
              />
            );
          })}
        </div>
      )}
    </CollapsibleSection>
  );
}
