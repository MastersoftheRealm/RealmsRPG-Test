/**
 * Archetype Selector
 * ==================
 * Shared component for selecting archetype type (Martial/Power/Powered-Martial)
 * with a slider for Powered-Martial allocation.
 * Used in creature creator and character creator.
 */

'use client';

import { cn } from '@/lib/utils';
import { PoweredMartialSlider, InfoTippy } from '@/components/patterns';
import { ARCHETYPE_CATEGORY_INFO } from '@/lib/constants/copy';

export type ArchetypeType = 'martial' | 'power' | 'powered-martial';

export interface ArchetypeSelectorProps {
  /** Currently selected archetype type */
  value: ArchetypeType;
  /** Power proficiency value (for powered-martial) */
  powerProficiency: number;
  /** Martial proficiency value (for powered-martial) */
  martialProficiency: number;
  /** Maximum proficiency points available */
  maxProficiency: number;
  /** Callback when archetype type changes */
  onTypeChange: (type: ArchetypeType) => void;
  /** Callback when proficiency allocation changes */
  onProficiencyChange: (power: number, martial: number) => void;
  /** Whether the component is in compact mode */
  compact?: boolean | undefined;
  /** Whether selection is disabled/locked */
  disabled?: boolean | undefined;
  /** Allow 0 power or 0 martial on the PM slider (creature creator) */
  allowZeroEnds?: boolean | undefined;
  /** Long descriptions in hover tooltips instead of card body copy. */
  descriptionsInTooltip?: boolean | undefined;
  /** Hide the read-only proficiency row for pure Power/Martial (summary may show it). */
  hideDedicatedProficiencyRow?: boolean | undefined;
}

/** Selector-only icons; titles/descriptions come from ARCHETYPE_CATEGORY_INFO. */
const ARCHETYPE_ICONS: Record<ArchetypeType, string> = {
  martial: '⚔️',
  power: '✨',
  'powered-martial': '⚡',
};

export function ArchetypeSelector({
  value,
  powerProficiency,
  martialProficiency,
  maxProficiency,
  onTypeChange,
  onProficiencyChange,
  compact = false,
  disabled = false,
  allowZeroEnds = false,
  descriptionsInTooltip = false,
  hideDedicatedProficiencyRow = false,
}: ArchetypeSelectorProps) {
  const handleTypeChange = (type: ArchetypeType) => {
    if (disabled) return;
    onTypeChange(type);

    // Auto-set proficiency based on type
    if (type === 'martial') {
      onProficiencyChange(0, maxProficiency);
    } else if (type === 'power') {
      onProficiencyChange(maxProficiency, 0);
    } else {
      // Powered-martial: split evenly or keep current slider
      const power = Math.floor(maxProficiency / 2);
      onProficiencyChange(power, maxProficiency - power);
    }
  };

  return (
    <div className="space-y-4">
      {/* Archetype Type Selection */}
      <div className={cn('grid gap-3', compact ? 'grid-cols-3' : 'grid-cols-1 sm:grid-cols-3')}>
        {(['martial', 'power', 'powered-martial'] as ArchetypeType[]).map((type) => {
          const info = ARCHETYPE_CATEGORY_INFO[type];
          const isSelected = value === type;

          const card = (
            <button
              key={type}
              type="button"
              onClick={() => handleTypeChange(type)}
              disabled={disabled}
              className={cn(
                'w-full transition-colors',
                descriptionsInTooltip
                  ? 'flex min-h-[5.25rem] flex-col items-center justify-center gap-1.5 rounded-lg border-2 px-2 py-3 text-center'
                  : 'rounded-xl border-2 p-4 text-left',
                isSelected
                  ? 'border-primary-outline-border bg-primary-subtle-bg ring-2 ring-primary-500/25'
                  : 'border-border-light bg-surface hover:border-border',
                disabled && 'cursor-not-allowed opacity-50',
              )}
            >
              {descriptionsInTooltip ? (
                <>
                  <span className="text-2xl leading-none" aria-hidden="true">
                    {ARCHETYPE_ICONS[type]}
                  </span>
                  <span className="text-sm leading-tight font-bold text-primary-fg">
                    {info.title}
                  </span>
                </>
              ) : (
                <>
                  <div className="mb-2 flex items-center gap-2">
                    <span className="text-2xl" aria-hidden="true">
                      {ARCHETYPE_ICONS[type]}
                    </span>
                    <h3 className="font-bold text-primary-fg">{info.title}</h3>
                  </div>
                  {!compact && (
                    <p className="text-secondary text-xs dark:text-text-secondary">
                      {info.description}
                    </p>
                  )}
                </>
              )}
            </button>
          );

          if (descriptionsInTooltip) {
            return (
              <InfoTippy key={type} content={info.description} label={`About ${info.title}`}>
                {card}
              </InfoTippy>
            );
          }

          return card;
        })}
      </div>

      {/* Powered-Martial Slider */}
      {value === 'powered-martial' && (
        <PoweredMartialSlider
          powerValue={powerProficiency}
          martialValue={martialProficiency}
          maxPoints={maxProficiency}
          onChange={(power, martial) => onProficiencyChange(power, martial)}
          disabled={disabled}
          allowZeroEnds={allowZeroEnds}
        />
      )}

      {/* Non-slider display for Martial/Power */}
      {value !== 'powered-martial' && !hideDedicatedProficiencyRow && (
        <div className="rounded-xl border border-border-light bg-surface-secondary p-4">
          <div className="flex items-center justify-between">
            <span className="text-secondary text-sm dark:text-text-secondary">
              {value === 'martial' ? 'Martial Proficiency' : 'Power Proficiency'}
            </span>
            <span
              className={cn(
                'text-xl font-bold',
                value === 'martial' ? 'text-martial-fg' : 'text-power-fg',
              )}
            >
              +{maxProficiency}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
