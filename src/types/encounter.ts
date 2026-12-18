/**
 * Encounter Types
 * ================
 * Types for the Encounters system (combat, skill, mixed).
 * Extends existing Combatant types from encounter-tracker.
 */

// ARCH-01: combatant domain types live here (in src/types), not in a component.
// The encounter-tracker component re-exports these for its own imports.

export type CombatantType = 'ally' | 'enemy' | 'companion';

export interface CombatantCondition {
  name: string;
  level: number;
}

export interface Combatant {
  id: string;
  name: string;
  initiative: number;
  acuity: number;
  maxHealth: number;
  currentHealth: number;
  maxEnergy: number;
  currentEnergy: number;
  armor: number;
  evasion: number;
  ap: number;
  conditions: CombatantCondition[];
  notes: string;
  combatantType: CombatantType;
  isAlly: boolean;
  isSurprised: boolean;
}

export interface ConditionDef {
  name: string;
  leveled: boolean;
  description: string;
}

/** Type of encounter */
export type EncounterType = 'combat' | 'skill' | 'mixed';

/** Status of an encounter */
export type EncounterStatus = 'preparing' | 'active' | 'paused' | 'completed';

/** Source type for combatants added from library/campaign */
export type CombatantSource = 'manual' | 'creature-library' | 'campaign-character';

/** Extended combatant with source tracking */
export interface TrackedCombatant extends Combatant {
  /** Where this combatant was added from */
  sourceType?: CombatantSource | undefined;
  /** Original ID (creature library ID or character ID) */
  sourceId?: string | undefined;
  /** When sourceType is campaign-character, the character owner's user ID (for HP/EN sync) */
  sourceUserId?: string | undefined;
}

/** Participant side in skill encounter (when using initiative) */
export type SkillParticipantType = 'ally' | 'enemy';

/** A participant in a skill encounter */
export interface SkillParticipant {
  id: string;
  name: string;
  hasRolled: boolean;
  rollValue?: number | undefined;
  /** Successes contributed by this roll (1 + floor((roll-DS)/5) when roll >= DS) */
  successCount?: number | undefined;
  /** Failures contributed by this roll (1 + floor((DS-roll)/5) when roll < DS) */
  failureCount?: number | undefined;
  isSuccess?: boolean | undefined; // legacy, derived from successCount > 0
  skillUsed?: string | undefined;
  notes?: string | undefined;
  /** When true, participant helped but roll doesn't count toward encounter totals */
  isHelping?: boolean | undefined;
  /** RM bonus applied to this participant's roll (e.g. +2, +4) for situational benefits */
  rmBonus?: number | undefined;
  /** Source tracking */
  sourceType?: CombatantSource | undefined;
  sourceId?: string | undefined;
  sourceUserId?: string | undefined;
  /** Initiative order (when useInitiative is true) */
  initiative?: number | undefined;
  /** Ally or enemy (when useInitiative is true) */
  participantType?: SkillParticipantType | undefined;
}

/** State for a skill encounter */
export interface SkillEncounterState {
  /** Difficulty Score — default: 10 + floor(partyLevel / 2) */
  difficultyScore: number;
  /** Participants in the skill encounter */
  participants: SkillParticipant[];
  /** Running total of successes (each 5 over DS = +1) */
  currentSuccesses: number;
  /** Running total of failures (each 5 under DS = +1). Net = successes - failures */
  currentFailures: number;
  /** RM-added successes (buttons "Additional Success") */
  additionalSuccesses?: number | undefined;
  /** RM-added failures (buttons "Additional Failure") */
  additionalFailures?: number | undefined;
  /** RM-configured threshold to overcome the encounter */
  requiredSuccesses?: number | undefined;
  /** RM-configured failure limit before the encounter fails */
  maxFailures?: number | undefined;
  /** When true, track turns and use initiative (roll, sort, drag, ally/enemy) */
  useInitiative?: boolean | undefined;
  /** Current turn index when useInitiative is true */
  currentTurnIndex?: number | undefined;
  /** Sequence: manual running total of successes across multiple skill encounters */
  sequenceSuccesses?: number | undefined;
  /** Sequence: manual running total of failures across multiple skill encounters */
  sequenceFailures?: number | undefined;
  /** @deprecated Legacy target for failures */
  requiredFailures?: number | undefined;
}

/** Full encounter document stored in Supabase */
export interface Encounter {
  id: string;
  name: string;
  description?: string | undefined;
  type: EncounterType;
  status: EncounterStatus;

  /** Optional campaign; when set, "Add all Characters" adds all campaign characters. */
  campaignId?: string | undefined;

  // Combat state (combat + mixed)
  combatants: TrackedCombatant[];
  round: number;
  currentTurnIndex: number;
  isActive: boolean;
  applySurprise: boolean;
  /**
   * When not false, the roster stays in initiative order as combatants are added
   * or their initiative changes, when the encounter starts, and at each new round.
   * Omitted means on.
   */
  autoSortInitiative?: boolean | undefined;

  // Skill state (skill + mixed)
  skillEncounter?: SkillEncounterState | undefined;

  // Metadata
  createdAt?: Date | string | undefined;
  updatedAt?: Date | string | undefined;
  rulesVersion?: string | undefined;
}

/** Summary for list views */
export interface EncounterSummary {
  id: string;
  name: string;
  description?: string | undefined;
  type: EncounterType;
  status: EncounterStatus;
  combatantCount: number;
  participantCount: number;
  round: number;
  updatedAt?: Date | string | undefined;
  createdAt?: Date | string | undefined;
  rulesVersion?: string | undefined;
}

/** Fresh skill-encounter state (shared by encounter creation and route bootstrap defaults). */
export function defaultSkillEncounterState(): SkillEncounterState {
  return {
    difficultyScore: 10,
    participants: [],
    currentSuccesses: 0,
    currentFailures: 0,
    additionalSuccesses: 0,
    additionalFailures: 0,
    requiredSuccesses: 1,
    maxFailures: 3,
  };
}

/** Default values for creating a new encounter */
export function createDefaultEncounter(
  type: EncounterType,
  name: string,
  description?: string,
): Omit<Encounter, 'id'> {
  return {
    name,
    description,
    type,
    status: 'preparing',
    combatants: [],
    round: 0,
    currentTurnIndex: -1,
    isActive: false,
    applySurprise: false,
    ...(type === 'skill' || type === 'mixed'
      ? { skillEncounter: defaultSkillEncounterState() }
      : {}),
  };
}
