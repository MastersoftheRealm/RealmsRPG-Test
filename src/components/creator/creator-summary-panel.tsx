/**
 * Creator Summary Panel
 * =====================
 * Unified sticky sidebar for all creator tools.
 * Supports:
 * - Cost stat boxes (Energy, TP, Currency, etc.)
 * - Quick stats (HP, EN, SPD, etc.)
 * - Resource items with remaining points
 * - Stat rows (key-value pairs)
 * - Breakdown lists (TP sources, properties, etc.)
 * - Custom content via children
 */

'use client';

import { cn } from '@/lib/utils';
import { Card, DescriptorChip } from '@/components/ui';
import { formatModifier } from '@/components/patterns/list/creature-stat-block-helpers';
import type { chipVariants } from '@/components/ui/chip';
import type { VariantProps } from 'class-variance-authority';
import type { ReactNode } from 'react';

export interface CreatorSummaryArchetypeBanner {
  label: string;
  subtitle?: string | undefined;
  tone?: 'power' | 'martial' | 'powered-martial' | 'default' | undefined;
}

export interface CreatorSummaryVitalsStrip {
  health: number;
  energy: number;
  speed: number;
  evasion: number;
  /** Omitted from the strip when 0 or unset. */
  damageReduction?: number | undefined;
}

export interface CreatorSummaryAbilityCell {
  abbr: string;
  value: number;
}

export interface CreatorSummaryQuickReference {
  archetype: CreatorSummaryArchetypeBanner;
  vitals: CreatorSummaryVitalsStrip;
  abilities: CreatorSummaryAbilityCell[];
}

type ChipVariant = NonNullable<VariantProps<typeof chipVariants>['variant']>;

interface SummaryItem {
  /** Label for the resource */
  label: string;
  /** Remaining/available points */
  remaining: number;
  /** Total points available (optional, for display) */
  total?: number | undefined;
  /** Custom color variant */
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info' | undefined;
}

interface CostStat {
  /** Label below the value */
  label: string;
  /** The stat value */
  value: string | number;
  /** Lucide icon component */
  icon?: ReactNode | undefined;
  /** Color theme: energy (blue), tp (purple), health (red), currency (amber) */
  color: 'energy' | 'tp' | 'health' | 'currency';
  /** Optional InfoTippy beside the label */
  help?: ReactNode | undefined;
}

interface StatRow {
  /** Left-side label */
  label: string;
  /** Right-side value */
  value: string | number;
  /** Optional custom color for value (for negative values, etc.) */
  valueColor?: string | undefined;
}

interface BreakdownList {
  /** Section title */
  title: string;
  /** List items (can be strings or objects with label and optional detail) */
  items: Array<string | { label: string; detail?: string | undefined }>;
}

export interface CreatorSummaryPanelProps {
  /** Title of the summary panel */
  title: string;
  /** Large cost stat boxes at top (Energy/TP/Currency) */
  costStats?: CostStat[] | undefined;
  /** Badge displayed prominently (for rarity, etc.) */
  badge?:
    | {
        label: string;
        variant?: ChipVariant | undefined;
        /** @deprecated Prefer `variant` (canonical chip token) */
        className?: string | undefined;
      }
    | undefined;
  /** Summary items to display (resource tracking with remaining points) */
  items?: SummaryItem[] | undefined;
  /** Optional quick stats section (HP, EN, SPD chips) */
  quickStats?:
    | {
        label: string;
        value: string | number;
        color?: string | undefined;
      }[]
    | undefined;
  /** Key-value stat rows */
  statRows?: StatRow[] | undefined;
  /** Breakdown lists (TP sources, properties, etc.) */
  breakdowns?: BreakdownList[] | undefined;
  /** Compact resource boxes at top (e.g. ability pts, skill pts - for creature creator) */
  resourceBoxes?:
    | Array<{
        label: string;
        value: number | string;
        variant?: SummaryItem['variant'] | undefined;
      }>
    | undefined;
  /** Line items as sentences: "Skills: Stealth +3, Athletics -1" (D&D stat block style) */
  lineItems?: Array<{ label: string; items: string[] }> | undefined;
  /** Abilities as chips (e.g. STR +2, VIT +1) — rendered in a section "Abilities" below quickStats with border/chip style */
  abilitiesChips?: Array<{ abbr: string; value: number }> | undefined;
  /** Label above resourceBoxes (e.g. "Build budget") to separate spend trackers from quick reference. */
  resourceSectionLabel?: string | undefined;
  /** Stat-block style quick reference (archetype, vitals, ability row). Replaces quickStats + abilitiesChips when set. */
  quickReference?: CreatorSummaryQuickReference | undefined;
  /** Neutral budget tiles; only `danger` stays semantic (creature sidebar). */
  resourceBoxesNeutral?: boolean | undefined;
  /** Fixed column count for resourceBoxes (e.g. 2 for a 3×2 grid). */
  resourceBoxColumns?: 2 | 3 | undefined;
  /** Additional content at the bottom */
  children?: ReactNode | undefined;
  /** Help row under cost stats (e.g. Innate Power tip) */
  costHelp?: ReactNode | undefined;
  /** Additional class names */
  className?: string | undefined;
}

const ARCHETYPE_TONE_CLASS: Record<NonNullable<CreatorSummaryArchetypeBanner['tone']>, string> = {
  power: 'border-power-border bg-power-light text-power-fg',
  martial: 'border-martial-border bg-martial-light text-martial-fg',
  'powered-martial':
    'border-power-border bg-gradient-to-r from-power-light to-martial-light text-text-primary',
  default: 'border-border-light bg-surface-alt text-text-primary',
};

const COST_STAT_COLORS: Record<CostStat['color'], { bg: string; text: string }> = {
  energy: { bg: 'bg-energy-light', text: 'text-energy-text' },
  tp: { bg: 'bg-tp-light', text: 'text-tp-text' },
  health: { bg: 'bg-health-light', text: 'text-health' },
  currency: { bg: 'bg-currency-light', text: 'text-currency-text' },
};

function getVariantClasses(variant: SummaryItem['variant'], remaining: number | string): string {
  const numericRemaining = typeof remaining === 'number' ? remaining : Number.NaN;
  // Auto-determine variant based on remaining if not specified
  if (!variant) {
    if (!Number.isNaN(numericRemaining) && numericRemaining < 0) variant = 'danger';
    else if (!Number.isNaN(numericRemaining) && numericRemaining === 0) variant = 'success';
    else variant = 'info';
  }

  switch (variant) {
    case 'danger':
      return 'bg-danger-light text-danger-fg';
    case 'success':
      return 'bg-success-light text-success-fg';
    case 'warning':
      return 'bg-warning-light text-warning-fg';
    case 'info':
      return 'bg-info-light text-info-fg';
    default:
      return 'bg-surface-alt text-secondary';
  }
}

export function CreatorSummaryPanel({
  title,
  costStats,
  badge,
  items,
  quickStats,
  statRows,
  breakdowns,
  resourceBoxes,
  lineItems,
  abilitiesChips,
  resourceSectionLabel,
  quickReference,
  resourceBoxesNeutral = false,
  resourceBoxColumns,
  children,
  costHelp,
  className,
}: CreatorSummaryPanelProps) {
  const showLegacyQuickStats = !quickReference && quickStats && quickStats.length > 0;
  const showLegacyAbilities = !quickReference && abilitiesChips && abilitiesChips.length > 0;
  const visibleLineItems = lineItems?.filter((li) => li.items.length > 0) ?? [];
  return (
    <Card className={cn('w-full p-6 shadow-md', className)}>
      <h2 className="mb-4 text-lg font-bold text-text-primary">{title}</h2>

      {/* Resource boxes (creature summary). Tracks follow the panel, not the viewport:
          five columns in the desktop sidebar squeeze values and split labels (86e3jxgx8). */}
      {resourceBoxes && resourceBoxes.length > 0 && (
        <div className="mb-4">
          {resourceSectionLabel ? (
            <p className="mb-2 text-[10px] font-semibold tracking-wider text-text-muted uppercase">
              {resourceSectionLabel}
            </p>
          ) : null}
          <div
            className={cn(
              'grid gap-2',
              resourceBoxColumns === 2
                ? 'grid-cols-2'
                : resourceBoxColumns === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]',
            )}
          >
            {resourceBoxes.map((box, i) => (
              <div
                key={i}
                className={cn(
                  'rounded-lg border border-border-light px-3 py-2 text-center text-sm',
                  resourceBoxesNeutral
                    ? box.variant === 'danger'
                      ? getVariantClasses('danger', box.value)
                      : 'bg-surface-alt text-text-primary'
                    : getVariantClasses(box.variant, box.value),
                )}
              >
                <div className="text-base font-bold break-normal text-inherit tabular-nums">
                  {typeof box.value === 'number' ? box.value.toLocaleString() : box.value}
                </div>
                <div className="text-[10px] font-semibold tracking-wide break-normal text-inherit uppercase">
                  {box.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {quickReference ? (
        <div className="mb-4 space-y-3 border-b border-border-light pb-4">
          <p className="text-[10px] font-semibold tracking-wider text-text-muted uppercase">
            Quick reference
          </p>
          <div
            className={cn(
              'rounded-lg border px-3 py-2.5 text-center',
              ARCHETYPE_TONE_CLASS[quickReference.archetype.tone ?? 'default'],
            )}
          >
            <p className="text-sm font-bold tracking-tight">{quickReference.archetype.label}</p>
            {quickReference.archetype.subtitle ? (
              <p className="mt-0.5 text-xs font-medium opacity-90">
                {quickReference.archetype.subtitle}
              </p>
            ) : null}
          </div>
          <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <div className="flex min-w-0 flex-col items-center rounded-lg border border-health-border/60 bg-health-light/50 px-2 py-2.5 text-center shadow-sm">
              <dd className="text-xl leading-none font-bold text-health tabular-nums">
                {quickReference.vitals.health}
              </dd>
              <dt className="mt-1 text-[11px] leading-tight font-medium text-health">Health</dt>
            </div>
            <div className="flex min-w-0 flex-col items-center rounded-lg border border-energy-border/60 bg-energy-light/50 px-2 py-2.5 text-center shadow-sm">
              <dd className="text-xl leading-none font-bold text-energy-text tabular-nums">
                {quickReference.vitals.energy}
              </dd>
              <dt className="mt-1 text-[11px] leading-tight font-medium text-energy-text">
                Energy
              </dt>
            </div>
            <div className="flex min-w-0 flex-col items-center rounded-lg border border-border-light bg-surface-alt px-2 py-2.5 text-center shadow-sm">
              <dd className="text-xl leading-none font-bold text-text-primary tabular-nums">
                {quickReference.vitals.speed}
              </dd>
              <dt className="mt-1 text-[11px] leading-tight font-medium text-text-secondary">
                Speed
              </dt>
            </div>
            <div className="flex min-w-0 flex-col items-center rounded-lg border border-border-light bg-surface-alt px-2 py-2.5 text-center shadow-sm">
              <dd className="text-xl leading-none font-bold text-text-primary tabular-nums">
                {quickReference.vitals.evasion}
              </dd>
              <dt className="mt-1 text-[11px] leading-tight font-medium text-text-secondary">
                Evasion
              </dt>
            </div>
          </dl>
          {quickReference.vitals.damageReduction != null &&
          quickReference.vitals.damageReduction > 0 ? (
            <p className="text-center text-xs text-text-secondary">
              Damage reduction{' '}
              <span className="font-bold text-text-primary tabular-nums">
                {quickReference.vitals.damageReduction}
              </span>
            </p>
          ) : null}
          <div className="grid grid-cols-6 gap-1.5">
            {quickReference.abilities.map((ab) => (
              <div
                key={ab.abbr}
                className="flex flex-col items-center rounded-lg border border-border-light bg-surface-alt px-0.5 py-2 shadow-sm"
              >
                <span className="text-lg leading-none font-bold text-text-primary tabular-nums">
                  {formatModifier(ab.value)}
                </span>
                <span className="mt-1 text-[10px] font-bold tracking-wide text-text-muted">
                  {ab.abbr}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Badge (Rarity, etc.) */}
      {badge && (
        <div className="mb-6 text-center">
          {badge.variant ? (
            <DescriptorChip variant={badge.variant} size="lg" className="font-bold">
              {badge.label}
            </DescriptorChip>
          ) : (
            <DescriptorChip size="lg" className={cn('font-bold', badge.className)}>
              {badge.label}
            </DescriptorChip>
          )}
        </div>
      )}

      {/* Cost Stats (Energy/TP/Currency boxes) */}
      {costStats && costStats.length > 0 && (
        <div
          className={cn(
            'mb-6 grid gap-4',
            costStats.length === 2
              ? 'grid-cols-2'
              : costStats.length === 3
                ? 'grid-cols-3'
                : 'grid-cols-2',
          )}
        >
          {costStats.map((stat, index) => {
            const colors = COST_STAT_COLORS[stat.color];
            return (
              <div key={index} className={cn('rounded-lg p-4 text-center', colors.bg)}>
                {stat.icon && (
                  <div className={cn('mx-auto mb-1 h-6 w-6', colors.text)}>{stat.icon}</div>
                )}
                <div className={cn('text-2xl font-bold', colors.text)}>
                  {typeof stat.value === 'number' ? stat.value.toLocaleString() : stat.value}
                </div>
                <div
                  className={cn(
                    'inline-flex items-center justify-center gap-0.5 text-xs',
                    colors.text,
                  )}
                >
                  {stat.label}
                  {stat.help}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {costHelp ? <div className="-mt-2 mb-4">{costHelp}</div> : null}

      {/* Quick Stats (HP, EN, SPD chips) */}
      {showLegacyQuickStats && (
        <div className="mb-4 flex flex-wrap gap-2 border-b border-border-light pb-4">
          {quickStats!.map((stat, index) => (
            <div
              key={index}
              className={cn(
                'flex items-center gap-2 rounded-lg border border-border-light px-3 py-1.5 text-sm',
                stat.color || 'bg-surface-alt',
              )}
            >
              <span className="text-text-muted">{stat.label}</span>
              <span className="font-bold text-text-primary">{stat.value}</span>
            </div>
          ))}
        </div>
      )}

      {/* Abilities (chip/border style, same family as HP/EVA) */}
      {showLegacyAbilities && (
        <div className="mb-4 border-b border-border-light pb-4">
          <h3 className="mb-2 text-sm font-semibold text-text-secondary dark:text-text-primary">
            Abilities
          </h3>
          <div className="flex flex-wrap gap-2">
            {abilitiesChips!.map((ab, index) => (
              <span
                key={index}
                className="inline-flex items-center gap-1 rounded-lg border border-border-light bg-surface-alt px-3 py-1.5 text-sm font-medium text-text-primary"
              >
                <span className="text-text-muted">{ab.abbr}</span>
                <span>
                  {ab.value >= 0 ? '+' : ''}
                  {ab.value}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Stat Rows (key-value pairs) */}
      {statRows && statRows.length > 0 && (
        <div
          className={cn(
            'space-y-2 text-sm',
            visibleLineItems.length > 0 || children ? 'mb-4' : 'mb-0',
          )}
        >
          {statRows.map((row, index) => (
            <div key={index} className="flex justify-between">
              <span className="text-text-secondary dark:text-text-primary">{row.label}:</span>
              <span className={cn('font-medium text-text-primary', row.valueColor)}>
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Resource Items (with remaining points) */}
      {items && items.length > 0 && (
        <div className="space-y-3">
          {items.map((item, index) => (
            <div
              key={index}
              className={cn(
                'flex items-center justify-between rounded-lg p-3',
                getVariantClasses(item.variant, item.remaining),
              )}
            >
              <span className="text-sm font-medium text-inherit opacity-80">{item.label}</span>
              <span className="font-bold">
                {item.remaining}
                {typeof item.total === 'number' && (
                  <span className="ml-1 text-xs text-text-muted">/ {item.total}</span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Line items (D&D stat block style: "Skills: X, Y, Z") */}
      {visibleLineItems.length > 0 && (
        <div className="mt-4 space-y-2 border-t border-border-subtle pt-4 text-sm">
          {visibleLineItems.map((li, i) => (
            <div key={i}>
              <span className="font-medium text-text-secondary dark:text-text-primary">
                {li.label}:{' '}
              </span>
              <span className="text-text-primary">{li.items.join(', ')}</span>
            </div>
          ))}
        </div>
      )}

      {/* Breakdown Lists (TP sources, properties, etc.) */}
      {breakdowns && breakdowns.length > 0 && (
        <>
          {breakdowns.map((breakdown, index) => (
            <div key={index} className="mt-4 border-t border-border-subtle pt-4">
              <h3 className="mb-2 text-sm font-medium text-text-secondary dark:text-text-primary">
                {breakdown.title}
              </h3>
              <ul className="space-y-1 text-xs text-text-secondary dark:text-text-primary">
                {breakdown.items.map((item, i) => (
                  <li key={i}>
                    •{' '}
                    {typeof item === 'string' ? (
                      item
                    ) : (
                      <>
                        {item.label}
                        {item.detail && (
                          <span className="ml-1 text-text-muted">({item.detail})</span>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}

      {/* Additional Content */}
      {children && <div className="mt-4 border-t border-border-light pt-4">{children}</div>}
    </Card>
  );
}
