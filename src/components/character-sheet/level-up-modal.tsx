/**
 * Level Up Modal
 * ===============
 * Modal for leveling up a character, showing gains and allowing allocation.
 */

'use client';

import { useState, useMemo } from 'react';
import { ArrowUp, ArrowDown, Star, Heart, Shield, Sword, Check } from 'lucide-react';
import { Modal, Button, Alert } from '@/components/ui';
import { DecrementButton, IncrementButton } from '@/components/patterns';
import { PathLevelGuidance } from '@/components/character-sheet/path-level-guidance';
import {
  calculateAbilityPoints,
  calculateSkillPointsForEntity,
  calculateHealthEnergyPool,
  calculateProficiency,
  calculateTrainingPoints,
  calculateMaxArchetypeFeats,
  calculateMaxCharacterFeats,
} from '@/lib/game/formulas';
import { getArchetypeAbilityScore } from '@/lib/game/calculations';
import { useCodexSkills, useGameRules } from '@/hooks';
import type { CoreRulesMap } from '@/types/core-rules';
import type { Character, ArchetypeCategory } from '@/types';
import { buildLevelDownOverspendWarning } from '@/lib/character/sheet-edit-notification';

interface LevelUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  character: Character;
  /** Codex-hydrated character for path guidance (name + path_data). Falls back to `character`. */
  displayCharacter?: Character | undefined;
  characterSpeciesSkills?: string[] | undefined;
  featsDb?: Array<{ id: string; feat_lvl?: number | undefined }> | undefined;
  onConfirm: (newLevel: number) => void;
}

interface ProgressionDelta {
  healthEnergy: number;
  abilityPoints: number;
  skillPoints: number;
  trainingPoints: number;
  proficiency: number;
  archetypeFeats: number;
  characterFeats: number;
}

function formatDelta(value: number) {
  return value >= 0 ? `+${value}` : `${value}`;
}

export function calculateLevelGains(
  currentLevel: number,
  newLevel: number,
  highestAbility: number = 0,
  archetypeType?: ArchetypeCategory,
  rules?: Partial<CoreRulesMap>,
  archetypeChoices?: Record<number, 'innate' | 'feat'>,
): ProgressionDelta {
  const currentHE = calculateHealthEnergyPool(currentLevel, 'PLAYER', false, rules);
  const newHE = calculateHealthEnergyPool(newLevel, 'PLAYER', false, rules);

  const currentAP = calculateAbilityPoints(currentLevel, false, rules);
  const newAP = calculateAbilityPoints(newLevel, false, rules);

  const currentSP = calculateSkillPointsForEntity(currentLevel, 'character', rules);
  const newSP = calculateSkillPointsForEntity(newLevel, 'character', rules);

  const currentTP = calculateTrainingPoints(currentLevel, highestAbility, rules);
  const newTP = calculateTrainingPoints(newLevel, highestAbility, rules);

  const currentProf = calculateProficiency(currentLevel, false, rules);
  const newProf = calculateProficiency(newLevel, false, rules);

  return {
    healthEnergy: newHE - currentHE,
    abilityPoints: newAP - currentAP,
    skillPoints: newSP - currentSP,
    trainingPoints: newTP - currentTP,
    proficiency: newProf - currentProf,
    archetypeFeats:
      calculateMaxArchetypeFeats(newLevel, archetypeType, rules, archetypeChoices) -
      calculateMaxArchetypeFeats(currentLevel, archetypeType, rules, archetypeChoices),
    characterFeats:
      calculateMaxCharacterFeats(newLevel, rules) - calculateMaxCharacterFeats(currentLevel, rules),
  };
}

export function LevelUpModal({
  isOpen,
  onClose,
  character,
  displayCharacter,
  characterSpeciesSkills = [],
  featsDb = [],
  onConfirm,
}: LevelUpModalProps) {
  const { rules } = useGameRules();
  const { data: codexSkills = [] } = useCodexSkills();
  const currentLevel = character.level || 1;
  const maxLevel = 20; // Max level cap
  // Fresh target per open — parent remounts when showLevelUpModal becomes true.
  const [targetLevel, setTargetLevel] = useState(() =>
    Math.min(maxLevel, Math.max(1, currentLevel + 1)),
  );

  const minLevel = 1;
  const isLevelChange = targetLevel !== currentLevel;
  const isLevelDown = targetLevel < currentLevel;

  // Archetype Ability for Training Points: martial only, power only, or the higher of the two.
  const highestAbility = useMemo(() => getArchetypeAbilityScore(character), [character]);

  // Calculate level gains
  const gains = useMemo(() => {
    const archType = (character.archetype?.type || 'power') as ArchetypeCategory;
    return calculateLevelGains(
      currentLevel,
      targetLevel,
      highestAbility,
      archType,
      rules,
      character.archetypeChoices,
    );
  }, [currentLevel, targetLevel, highestAbility, character, rules]);

  // Get milestone info
  const getMilestones = () => {
    const milestones = [];

    // Check for ability point milestone (every 3 levels starting at 3)
    if (gains.abilityPoints > 0) {
      milestones.push(`+${gains.abilityPoints} Ability Point${gains.abilityPoints > 1 ? 's' : ''}`);
    }

    // Check for proficiency milestone (every 5 levels)
    if (gains.proficiency > 0) {
      milestones.push(`+${gains.proficiency} Proficiency`);
    }

    return milestones;
  };

  const handleConfirm = () => {
    if (!isLevelChange) return;
    onConfirm(targetLevel);
    onClose();
  };

  const milestones = getMilestones();

  const pathCharacter = displayCharacter ?? character;
  const showPathGuidance =
    !isLevelDown &&
    isLevelChange &&
    pathCharacter.archetypePathId?.trim() &&
    pathCharacter.archetype;

  const levelDownOverspendWarning = useMemo(() => {
    if (!isLevelDown || !isLevelChange) return null;
    return buildLevelDownOverspendWarning({
      character,
      targetLevel,
      characterSpeciesSkills,
      featsDb,
      rules,
      codexSkills,
    });
  }, [
    character,
    targetLevel,
    characterSpeciesSkills,
    codexSkills,
    featsDb,
    rules,
    isLevelDown,
    isLevelChange,
  ]);

  const featGainLines = [
    { label: 'Archetype', value: formatDelta(gains.archetypeFeats) },
    { label: 'Character', value: formatDelta(gains.characterFeats) },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Adjust Level"
      fullScreenOnMobile
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button size="lg" className="flex-1" onClick={handleConfirm} disabled={!isLevelChange}>
            {isLevelDown ? <ArrowDown className="h-5 w-5" /> : <ArrowUp className="h-5 w-5" />}
            Set Level to {targetLevel}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Level Selector */}
        <div className="text-center">
          <p className="mb-2 text-text-secondary">
            {character.name} • Level {currentLevel}
          </p>
          <div className="flex items-center justify-center gap-4">
            <DecrementButton
              onClick={() => setTargetLevel(Math.max(minLevel, targetLevel - 1))}
              disabled={targetLevel <= minLevel}
              size="lg"
              title="Decrease level"
            />
            <div className="text-center">
              <div className="text-5xl font-bold text-primary-link-fg">{targetLevel}</div>
              <div className="text-sm text-text-muted">New Level</div>
            </div>
            <IncrementButton
              onClick={() => setTargetLevel(Math.min(maxLevel, targetLevel + 1))}
              disabled={targetLevel >= maxLevel}
              size="lg"
              title="Increase level"
            />
          </div>
        </div>

        {levelDownOverspendWarning?.show && (
          <Alert variant="danger">{levelDownOverspendWarning.title}</Alert>
        )}

        {/* Milestones */}
        {milestones.length > 0 && !isLevelDown && (
          <div className="rounded-lg border border-tp-border bg-tp-light p-4 dark:border-warning-800/50 dark:bg-warning-900/30">
            <div className="mb-2 flex items-center gap-2 font-medium text-tp-text">
              <Star className="h-5 w-5" />
              Milestone Bonuses!
            </div>
            <ul className="space-y-1 text-sm text-tp-text/90">
              {milestones.map((m, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Check className="h-4 w-4" />
                  {m}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Gains Grid */}
        <div className="grid grid-cols-2 gap-3">
          <GainCard
            icon={<Heart className="h-5 w-5 text-danger-fg" />}
            label="Health & Energy"
            value={formatDelta(gains.healthEnergy)}
            description="Pool points"
          />
          <GainCard
            icon={<Sword className="h-5 w-5 text-warning-fg" />}
            label="Training Points"
            value={formatDelta(gains.trainingPoints)}
            description="For powers/techniques"
          />
          <GainCard
            icon={<Shield className="h-5 w-5 text-primary-fg" />}
            label="Skill Points"
            value={formatDelta(gains.skillPoints)}
            description="For skills"
          />
          <GainCard
            icon={<Star className="h-5 w-5 text-power-fg" />}
            label="Feats"
            lines={featGainLines}
          />
        </div>

        {showPathGuidance && pathCharacter.archetype && (
          <PathLevelGuidance
            archetype={pathCharacter.archetype}
            pathName={pathCharacter.archetype.name}
            targetLevel={targetLevel}
          />
        )}
      </div>
    </Modal>
  );
}

interface GainCardProps {
  icon: React.ReactNode;
  label: string;
  value?: string;
  description?: string;
  lines?: Array<{ label: string; value: string }>;
}

function GainCard({ icon, label, value, description, lines }: GainCardProps) {
  return (
    <div className="rounded-lg border border-border-light bg-surface-alt p-3">
      <div className="mb-1 flex items-center gap-2">
        {icon}
        <span className="text-sm font-medium text-text-secondary">{label}</span>
      </div>
      {lines && lines.length > 0 ? (
        <ul className="space-y-0.5">
          {lines.map((line) => (
            <li
              key={line.label}
              className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2"
            >
              <span className="text-xs text-text-muted">{line.label}</span>
              <span className="text-lg font-bold text-text-primary">{line.value}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-2xl font-bold text-text-primary">{value}</div>
      )}
      {description ? <div className="text-xs text-text-muted">{description}</div> : null}
    </div>
  );
}
