/**
 * Creature Creator — editor section islands (TASK-381 Phase 4; TASK-610 splits)
 * ===========================================================
 * Presentational form sections. State, stats, save/load, modals, and
 * CreatorPageShell stay in page.tsx.
 */

'use client';

import type { ReactNode } from 'react';
import { cn, formatListCellLabel } from '@/lib/utils';
import { SkillsAllocationPage, InfoTippy, RealmsImageField } from '@/components/patterns';
import { subSkillsHelp } from '@/lib/tooltips/tooltip-text';
import { Select } from '@/components/ui';
import {
  CreatorDescriptionField,
  CreatorNameField,
} from '@/components/creator/creator-text-fields';
import {
  AbilityScoreEditor,
  ArchetypeSelector,
  CollapsibleSection,
  HealthEnergyAllocator,
} from '@/components/creator';
import type { AbilityName } from '@/types';
import type { CreatureFeat as CodexCreatureFeat, Feat } from '@/hooks';
import type { SortState } from '@/components/patterns/list/list-header';
import type { CreatureState } from './creature-creator-types';
import type { CreatureFeat } from './transformers';
import type { CreatureInventoryTab } from './creature-creator-library-selectables';
import { CREATURE_TYPE_OPTIONS } from './creature-creator-constants';
import { CREATURE_LEVEL_SELECT_OPTIONS } from '@/lib/game';
import { CREATURE_SIZES } from '@/lib/game/creator-constants';
import { CreatureCreatorEditorTraitsSection } from './creature-creator-editor-traits-section';
import { CreatureCreatorMovementSection } from './creature-creator-movement-section';
import { CreatureCreatorSensesSection } from './creature-creator-senses-section';
import { CreatureCreatorEditorLoadoutSections } from './creature-creator-editor-loadout-sections';

const EMPTY_SPECIES_SKILL_IDS = new Set<string>();

type CreatureCreatorStatsSlice = {
  maxProficiencyPoints: number;
  hePool: number;
  maxHealth: number;
  maxEnergy: number;
  abilityPoints: number;
  abilitySpent: number;
  abilityRemaining: number;
  skillPoints: number;
  skillRemaining: number;
  heRemaining: number;
  resistanceFeatCost: number;
  weaknessFeatCost: number;
  immunityFeatCost: number;
  conditionImmunityFeatCost: number;
  featSpent: number;
  featPoints: number;
  featRemaining: number;
  currencyRemaining: number;
  currency: number;
  currencySpent: number;
  speed: number;
  evasion: number;
};

export type CreatureCreatorEditorProps = {
  isAdmin: boolean;
  creature: CreatureState;
  creatureLevel: number;
  creatureAbilityMin: number;
  creatureAbilityMax: number;
  stats: CreatureCreatorStatsSlice;
  skillPointsHelp: ReactNode;
  abilityPointsHelp: ReactNode;
  healthEnergyPoolHelp: ReactNode;
  skillAllocations: Record<string, number>;
  featsSummary: string;
  powersSummary: string;
  techniquesSummary: string;
  armamentsSummary: string;
  featSort: SortState;
  onFeatSort: (key: string) => void;
  sortedFeats: Array<
    CreatureFeat & {
      typeLabel: string;
      levelMeta?:
        | {
            family: Feat[];
            currentLevel: number;
            minLevel: number;
            maxQualified: number;
          }
        | undefined;
    }
  >;
  armamentSort: SortState;
  onArmamentSort: (key: string) => void;
  sortedArmaments: Array<{
    id: string;
    name: string;
    type: string;
    range: string;
    attack: string;
    damage: string;
    block: string;
    damageReduction: string;
    criticalRangeIncrease: string;
    tp: number | string;
    currency: string;
    quantity?: number | undefined;
    image_id?: string | null | undefined;
    image_url?: string | null | undefined;
  }>;
  updateCreature: (updates: Partial<CreatureState>) => void;
  updateAbility: (ability: AbilityName, value: number) => void;
  addToArray: (field: keyof CreatureState, item: string) => void;
  removeFromArray: (field: keyof CreatureState, item: string) => void;
  onSkillAllocationsChange: (next: Record<string, number>) => void;
  onDefenseChange: (defense: CreatureState['defenses']) => void;
  onCreatureFeatLevelChange: (
    feat: Pick<CreatureFeat, 'id' | 'name' | 'featSourceType'>,
    level: number,
  ) => void;
  onRemoveFeat: (feat: Pick<CreatureFeat, 'id' | 'name' | 'featSourceType'>) => void;
  onTogglePowerInnate: (powerId: string) => void;
  onRemovePower: (powerId: string) => void;
  onRemoveTechnique: (techniqueId: string) => void;
  onRemoveArmament: (armamentId: string) => void;
  onOpenFeatModal: () => void;
  onOpenPowerModal: () => void;
  onOpenTechniqueModal: () => void;
  onOpenArmamentModal: (tab?: CreatureInventoryTab) => void;
  creatureFeatsCatalog: CodexCreatureFeat[];
};

export function CreatureCreatorEditor(props: CreatureCreatorEditorProps) {
  const {
    isAdmin,
    creature,
    creatureLevel,
    creatureAbilityMin,
    creatureAbilityMax,
    stats,
    skillPointsHelp,
    abilityPointsHelp,
    healthEnergyPoolHelp,
    skillAllocations,
    onSkillAllocationsChange,
    onDefenseChange,
    updateCreature,
    updateAbility,
  } = props;

  return (
    <div className="creature-creator-dock-frame space-y-6">
      <CollapsibleSection
        title="Basic information"
        defaultExpanded
        collapsedSummary={
          creature.name.trim() || `${formatListCellLabel(creature.type)} · level ${creature.level}`
        }
      >
        <div className="space-y-4">
          <div
            className={cn(
              'grid min-w-0 gap-x-3 gap-y-1',
              isAdmin ? 'grid-cols-[auto_minmax(0,1fr)]' : 'grid-cols-1',
            )}
          >
            {isAdmin ? (
              <RealmsImageField
                variant="compact"
                compactSize="lg"
                className="row-span-2 self-end"
                categories="creature"
                imageId={creature.imageId}
                imageUrl={creature.imageUrl}
                onChange={({ imageId, imageUrl }) => updateCreature({ imageId, imageUrl })}
                entityName={creature.name}
                label="Creature card art"
                hint="Pick shared art from the image library. Uploads are saved to the shared image bank."
              />
            ) : null}
            <label
              htmlFor="creature-creator-name"
              className={cn(
                'block text-sm font-medium text-text-secondary',
                isAdmin && 'col-start-2',
              )}
            >
              Name
            </label>
            <div className={cn('min-w-0', isAdmin && 'col-start-2')}>
              <CreatorNameField
                id="creature-creator-name"
                value={creature.name}
                onChange={(name) => updateCreature({ name })}
                placeholder="Creature name..."
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="creature-creator-description"
              className="mb-1 block text-sm font-medium text-text-secondary"
            >
              Description
            </label>
            <CreatorDescriptionField
              id="creature-creator-description"
              value={creature.description}
              onChange={(description) => updateCreature({ description })}
              placeholder="Describe this creature's appearance, behavior, and special abilities..."
              rows={3}
            />
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-4">
            <Select
              label="Level"
              value={String(creature.level)}
              onChange={(e) => updateCreature({ level: parseFloat(e.target.value) })}
              options={CREATURE_LEVEL_SELECT_OPTIONS}
            />
            <Select
              label="Type"
              value={creature.type}
              onChange={(e) => updateCreature({ type: e.target.value })}
              options={CREATURE_TYPE_OPTIONS}
            />
            <Select
              label="Size"
              value={creature.size}
              onChange={(e) => updateCreature({ size: e.target.value })}
              options={CREATURE_SIZES.map((s: { value: string; label: string }) => ({
                value: s.value,
                label: s.label,
              }))}
            />
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="Archetype"
        subtitle="Martial, power, or powered-martial proficiency"
        collapsedSummary={formatListCellLabel(creature.archetypeType)}
      >
        <ArchetypeSelector
          value={creature.archetypeType}
          powerProficiency={creature.powerProficiency}
          martialProficiency={creature.martialProficiency}
          maxProficiency={stats.maxProficiencyPoints}
          onTypeChange={(type) => updateCreature({ archetypeType: type })}
          onProficiencyChange={(power, martial) =>
            updateCreature({
              powerProficiency: power,
              martialProficiency: martial,
            })
          }
          allowZeroEnds
          descriptionsInTooltip
          hideDedicatedProficiencyRow
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Health & energy"
        subtitle="Split H/E pool points between max Health and max Energy"
        collapsedSummary={`${stats.maxHealth} HP · ${stats.maxEnergy} EN`}
        titleAddon={
          <InfoTippy content={healthEnergyPoolHelp} label="Health and Energy pool help" />
        }
        points={{ spent: stats.heRemaining, total: stats.hePool }}
      >
        <HealthEnergyAllocator
          hpBonus={creature.hitPoints}
          energyBonus={creature.energyPoints}
          poolTotal={stats.hePool}
          maxHp={stats.maxHealth}
          maxEnergy={stats.maxEnergy}
          onHpChange={(val) => updateCreature({ hitPoints: val })}
          onEnergyChange={(val) => updateCreature({ energyPoints: val })}
          enableHoldRepeat
          hideChrome
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Abilities"
        subtitle="Ability scores and point-buy costs"
        titleAddon={<InfoTippy content={abilityPointsHelp} label="Ability point rules" />}
        points={{ spent: stats.abilityRemaining, total: stats.abilityPoints }}
      >
        <AbilityScoreEditor
          abilities={creature.abilities}
          totalPoints={stats.abilityPoints}
          onAbilityChange={updateAbility}
          maxAbility={creatureAbilityMax}
          minAbility={creatureAbilityMin}
          maxNegativeSum={null}
          isEditMode={true}
          compact={true}
          hidePointsStatus
          useHighAbilityCost={true}
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Skills & defenses"
        subtitle="Proficiencies, skill values, and defense bonuses"
        titleAddon={<InfoTippy content={skillPointsHelp} label="Skill allocation help" />}
        itemCount={Object.keys(skillAllocations).length}
        points={{ spent: stats.skillRemaining, total: stats.skillPoints }}
      >
        <SkillsAllocationPage
          entityType="creature"
          level={creatureLevel}
          abilities={creature.abilities}
          allocations={skillAllocations}
          defenseSkills={creature.defenses}
          speciesSkillIds={EMPTY_SPECIES_SKILL_IDS}
          onAllocationsChange={onSkillAllocationsChange}
          onDefenseChange={onDefenseChange}
          embeddedInShell
          hidePointsTracker
          className="max-w-none"
          addSubSkillAddon={
            <InfoTippy content={subSkillsHelp} label="Sub-skill help" placement="top" />
          }
        />
      </CollapsibleSection>

      <CreatureCreatorEditorTraitsSection {...props} />
      <CreatureCreatorMovementSection
        creature={creature}
        walkSpeed={stats.speed}
        catalog={props.creatureFeatsCatalog}
        updateCreature={props.updateCreature}
      />
      <CreatureCreatorSensesSection
        creature={creature}
        catalog={props.creatureFeatsCatalog}
        updateCreature={props.updateCreature}
      />
      <CreatureCreatorEditorLoadoutSections {...props} />
    </div>
  );
}
