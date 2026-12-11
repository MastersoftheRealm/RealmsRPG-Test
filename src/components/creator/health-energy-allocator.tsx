/**
 * Health/Energy Allocator
 * =======================
 * Shared component for allocating Health and Energy points from a shared pool.
 * Used in character creator, character sheet, and creature creator.
 *
 * Uses unified ValueStepper (ADR-0002) with hold-to-repeat for pool allocation.
 * Pool chrome is PointStatus (remaining / total) so Auto-allocate ticks down
 * the same way as Ability / Skill / Training Points trackers (TASK-729).
 *
 * Design notes:
 * - Domain color on totals / value text (Health green, Energy blue) — stepper **buttons** stay neutral
 * - Shows TOTAL value prominently, "points" allocated shown secondary
 *
 * Variants:
 * - "card": Full card layout with visual pool status (default, for creators)
 * - "inline": Compact horizontal layout with progress bars (for sheet edit mode)
 */

'use client';

import { cn } from '@/lib/utils';
import { PointStatus, ValueStepper } from '@/components/patterns';

export interface HealthEnergyAllocatorProps {
  /** Additional Health points allocated beyond base */
  hpBonus: number;
  /** Additional Energy points allocated beyond base */
  energyBonus: number;
  /** Total pool of points available */
  poolTotal: number;
  /** Calculated max Health after bonuses */
  maxHp: number;
  /** Calculated max Energy after bonuses */
  maxEnergy: number;
  /** Callback when Health allocation changes */
  onHpChange: (value: number) => void;
  /** Callback when Energy allocation changes */
  onEnergyChange: (value: number) => void;
  /** Layout variant: 'card' for creators, 'inline' for sheet */
  variant?: 'card' | 'inline' | undefined;
  /** Whether editing is disabled */
  disabled?: boolean | undefined;
  /** Enable hold-to-repeat with exponential acceleration */
  enableHoldRepeat?: boolean | undefined;
  /** Allow allocating more points than the pool provides (for manual overrides) */
  allowOverallocation?: boolean | undefined;
  /** Omit outer chrome when a parent CollapsibleSection shows the pool in its header. */
  hideChrome?: boolean | undefined;
}

function ResourceName({ full, abbrev }: { full: string; abbrev: string }) {
  return (
    <>
      <span className="lg:hidden">{abbrev}</span>
      <span className="hidden lg:inline">{full}</span>
    </>
  );
}

export function HealthEnergyAllocator({
  hpBonus,
  energyBonus,
  poolTotal,
  maxHp,
  maxEnergy,
  onHpChange,
  onEnergyChange,
  variant = 'card',
  disabled = false,
  enableHoldRepeat = false,
  allowOverallocation = false,
  hideChrome = false,
}: HealthEnergyAllocatorProps) {
  const spent = hpBonus + energyBonus;
  const remaining = poolTotal - spent;
  const isOverspent = remaining < 0;
  const isComplete = remaining === 0;
  const compactLabels = variant === 'inline';

  const maxHpBonus = allowOverallocation ? Infinity : hpBonus + remaining;
  const maxEnergyBonus = allowOverallocation ? Infinity : energyBonus + remaining;

  const poolStatus = (
    <PointStatus
      total={poolTotal}
      spent={spent}
      variant={compactLabels ? 'compact' : 'inline'}
      label={compactLabels ? 'remaining' : undefined}
      className={compactLabels ? 'max-w-full text-xs' : undefined}
    />
  );

  const healthLabel = compactLabels ? 'HP' : 'Health';
  const energyLabel = compactLabels ? 'EN' : 'Energy';

  const stepperGrid = (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <span className="min-w-[4.5rem] shrink-0 text-xl font-bold text-success-fg lg:min-w-[7.5rem]">
          {maxHp} <ResourceName full="Health" abbrev="HP" />
        </span>
        <ValueStepper
          value={hpBonus}
          onChange={onHpChange}
          min={0}
          max={maxHpBonus}
          size={variant === 'inline' ? 'sm' : 'lg'}
          variant={variant === 'inline' ? 'compact' : 'default'}
          colorVariant="health"
          enableHoldRepeat={enableHoldRepeat}
          disabled={disabled}
          decrementTitle="Remove Health points"
          incrementTitle="Add Health points"
        />
        <span className="shrink-0 text-sm whitespace-nowrap text-text-muted">pts</span>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <span
          className={cn(
            'min-w-[4.5rem] shrink-0 text-xl font-bold lg:min-w-[7.5rem]',
            variant === 'inline' ? 'text-info-fg' : 'text-info-fg',
          )}
        >
          {maxEnergy} <ResourceName full="Energy" abbrev="EN" />
        </span>
        <ValueStepper
          value={energyBonus}
          onChange={onEnergyChange}
          min={0}
          max={maxEnergyBonus}
          size={variant === 'inline' ? 'sm' : 'lg'}
          variant={variant === 'inline' ? 'compact' : 'default'}
          colorVariant="energy"
          enableHoldRepeat={enableHoldRepeat}
          disabled={disabled}
          decrementTitle="Remove Energy points"
          incrementTitle="Add Energy points"
        />
        <span className="shrink-0 text-sm whitespace-nowrap text-text-muted">pts</span>
      </div>
    </div>
  );

  if (hideChrome && variant === 'card') {
    return stepperGrid;
  }

  if (variant === 'inline') {
    return (
      <div
        className={cn(
          'rounded-xl border',
          isOverspent
            ? 'border-danger-300 bg-danger-light'
            : isComplete
              ? 'border-success-300 bg-success-light'
              : 'border-border-light bg-surface-secondary',
        )}
      >
        <div
          className={cn(
            'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-4 py-1.5',
            isOverspent
              ? 'border-danger-300'
              : isComplete
                ? 'border-success-300'
                : 'border-border-light',
          )}
        >
          <span className="min-w-0 text-xs font-semibold tracking-wide text-text-secondary uppercase">
            Health/Energy Allocation
          </span>
          {poolStatus}
        </div>

        <div className="flex min-w-0 flex-col gap-3 px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="shrink-0 text-lg font-bold text-success-fg">{maxHp} HP</span>
            <ValueStepper
              value={hpBonus}
              onChange={onHpChange}
              min={0}
              max={maxHpBonus}
              size="sm"
              variant="compact"
              colorVariant="health"
              enableHoldRepeat={enableHoldRepeat}
              disabled={disabled}
              decrementTitle={`Remove ${healthLabel} points`}
              incrementTitle={`Add ${healthLabel} points`}
            />
            <span className="text-xs text-text-muted">pts</span>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="shrink-0 text-lg font-bold text-info-fg">{maxEnergy} EN</span>
            <ValueStepper
              value={energyBonus}
              onChange={onEnergyChange}
              min={0}
              max={maxEnergyBonus}
              size="sm"
              variant="compact"
              colorVariant="energy"
              enableHoldRepeat={enableHoldRepeat}
              disabled={disabled}
              decrementTitle={`Remove ${energyLabel} points`}
              incrementTitle={`Add ${energyLabel} points`}
            />
            <span className="text-xs text-text-muted">pts</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'rounded-xl border',
        isOverspent
          ? 'border-danger-300 bg-danger-light'
          : isComplete
            ? 'border-success-300 bg-success-light'
            : 'border-border-light bg-surface-secondary',
      )}
    >
      <div
        className={cn(
          'flex items-center justify-between gap-3 border-b px-4 py-2',
          isOverspent
            ? 'border-danger-300'
            : isComplete
              ? 'border-success-300'
              : 'border-border-light',
        )}
      >
        <span className="text-sm font-medium text-text-secondary">Health/Energy Allocation</span>
        {poolStatus}
      </div>

      <div className="p-4">{stepperGrid}</div>
    </div>
  );
}
