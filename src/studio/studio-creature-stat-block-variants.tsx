'use client';

import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui';
import { mapLibraryCreatureToStatBlockData } from '@/lib/library/official-creature-list';
import type { LibraryCreature } from '@/types/library';
import { formatCreatureLevel, formatCreatureLevelLabel } from '@/lib/game';
import {
  creatureSizeDisplayLabel,
  uniqueCreatureLanguages,
} from '@/app/(main)/creature-creator/creature-trait-labels';
import { formatListCellLabel } from '@/lib/utils';
import { useGameRules } from '@/hooks';
import { calculateCreatureMaxHealth, calculateCreatureMaxEnergy } from '@/lib/game/encounter-utils';
import { calculateCreatureSpeed, calculateEvasion } from '@/lib/game/calculations';
import {
  formatArchetype,
  getAbilityValue,
  buildCreatureDefensesSummaryLine,
} from '@/components/patterns/list/creature-stat-block-helpers';
import { ABILITY_ORDER } from '@/types';
import { ABILITY_ABBR } from '@/lib/game/constants';

type VariantProps = { creature: LibraryCreature };

function useStatBlockDisplay(creature: LibraryCreature) {
  const { rules } = useGameRules();
  const data = useMemo(() => mapLibraryCreatureToStatBlockData(creature), [creature]);
  const level = data.level ?? 1;
  const abilities = data.abilities ?? {};
  const hpAlloc = data.hitPoints ?? data.hp ?? 0;
  const enAlloc = data.energyPoints ?? 0;
  const maxHp = calculateCreatureMaxHealth(level, abilities, hpAlloc);
  const maxEn = calculateCreatureMaxEnergy(level, abilities, enAlloc);
  const agility = getAbilityValue(abilities, 'agility');
  const speed = calculateCreatureSpeed(agility, rules, data.movementTypes);
  const evasion = calculateEvasion(agility, undefined, rules);
  const archetype = formatArchetype(data.powerProficiency, data.martialProficiency);
  const defensesLine = buildCreatureDefensesSummaryLine(abilities, data.defenses);
  const subline = `${formatCreatureLevelLabel(level)} ${creatureSizeDisplayLabel(data.size)} ${formatListCellLabel(data.type ?? 'creature')}`;

  return {
    data,
    maxHp,
    maxEn,
    speed,
    evasion,
    archetype,
    defensesLine,
    subline,
    languages: uniqueCreatureLanguages(data.languages ?? []),
  };
}

function StatTile({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className: string;
}) {
  return (
    <div className={`rounded-md px-3 py-2 text-center ${className}`}>
      <div className="text-xs font-medium opacity-80">{label}</div>
      <div className="text-base font-semibold">{value}</div>
    </div>
  );
}

/** Studio-only layout experiment A: compact split card with combat trackers. */
export function StudioCreatureStatBlockVariantA({ creature }: VariantProps) {
  const { data, maxHp, maxEn, speed, evasion, archetype, defensesLine, subline } =
    useStatBlockDisplay(creature);

  return (
    <div data-testid="studio-stat-block-variant-a">
      <p className="mb-2 text-xs font-semibold tracking-wide text-text-muted uppercase">
        STUDIO VARIANT A
      </p>
      <Card className="rounded-lg bg-surface-alt shadow-none">
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xl font-bold text-text-primary">{data.name}</p>
            <p className="text-sm text-text-secondary">{subline}</p>
            <p className="mt-1 text-sm text-text-secondary">
              {formatListCellLabel(archetype)}
              {defensesLine ? ` · ${defensesLine}` : ''}
            </p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[12rem]">
            <StatTile
              label="Health"
              value={String(maxHp)}
              className="bg-health-light text-health"
            />
            <StatTile
              label="Energy"
              value={String(maxEn)}
              className="bg-energy-light text-energy"
            />
            <StatTile
              label="SPD"
              value={String(speed)}
              className="border border-border-light bg-surface text-text-primary"
            />
            <StatTile
              label="EVA"
              value={String(evasion)}
              className="border border-border-light bg-surface text-text-primary"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/** Studio-only layout experiment B: stacked panel with ability strip. */
export function StudioCreatureStatBlockVariantB({ creature }: VariantProps) {
  const { data, maxHp, maxEn, archetype, defensesLine, subline, languages } =
    useStatBlockDisplay(creature);

  return (
    <div data-testid="studio-stat-block-variant-b">
      <p className="mb-2 text-xs font-semibold tracking-wide text-text-muted uppercase">
        STUDIO VARIANT B
      </p>
      <Card className="rounded-xl border-2 border-primary-subtle-border bg-surface shadow-md">
        <CardHeader className="space-y-1 pb-2">
          <CardTitle className="text-center text-lg text-text-primary">{data.name}</CardTitle>
          <p className="text-center text-sm text-text-secondary">
            {formatCreatureLevel(data.level ?? 1)} · {subline}
          </p>
        </CardHeader>
        <CardContent className="space-y-4 pt-0">
          <div className="flex flex-wrap justify-center gap-2">
            {ABILITY_ORDER.map((key) => (
              <span
                key={key}
                className="rounded-full border border-border-light bg-surface-alt px-3 py-1 text-sm text-text-primary"
              >
                {ABILITY_ABBR[key]} {getAbilityValue(data.abilities ?? {}, key)}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <StatTile label="HP" value={String(maxHp)} className="bg-health-light text-health" />
            <StatTile label="EN" value={String(maxEn)} className="bg-energy-light text-energy" />
            <StatTile
              label="Archetype"
              value={formatListCellLabel(archetype)}
              className="bg-primary-subtle-bg text-primary-fg"
            />
          </div>
          {defensesLine ? <p className="text-sm text-text-secondary">{defensesLine}</p> : null}
          {languages.length > 0 ? (
            <p className="text-sm text-text-muted">Languages: {languages.join(', ')}</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
