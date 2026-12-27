import { initialState } from '@/app/(main)/creature-creator/creature-creator-constants';
import type { CreatureState } from '@/app/(main)/creature-creator/creature-creator-types';
import type { LibraryCreature } from '@/types/library';

export const STUDIO_SAMPLE_NAME = 'STUDIO SAMPLE';

export function buildStudioSampleCreatureState(): CreatureState {
  return {
    ...initialState,
    name: STUDIO_SAMPLE_NAME,
  };
}

export function creatureStateToLibraryCreature(creature: CreatureState): LibraryCreature {
  return {
    id: 'studio-sample',
    docId: 'studio-sample',
    name: creature.name || STUDIO_SAMPLE_NAME,
    description: creature.description,
    level: creature.level,
    type: creature.type,
    size: creature.size,
    hitPoints: creature.hitPoints,
    energyPoints: creature.energyPoints,
    abilities: { ...creature.abilities },
    defenses: { ...creature.defenses },
    powerProficiency: creature.powerProficiency,
    martialProficiency: creature.martialProficiency,
    resistances: [...creature.resistances],
    weaknesses: [...creature.weaknesses],
    immunities: [...creature.immunities],
    conditionImmunities: [...creature.conditionImmunities],
    senses: [...creature.senses],
    movementTypes: [...creature.movementTypes],
    languages: [...creature.languages],
    skills: creature.skills.map((s) => ({
      name: s.name,
      value: s.value,
      proficient: s.proficient,
    })),
    powers: creature.powers.map((p) => ({ name: p.name, description: p.description })),
    techniques: creature.techniques.map((t) => ({ name: t.name })),
    feats: creature.feats.map((f) => ({ name: f.name, description: f.description })),
    weapons: creature.weapons.map((w) => ({ name: w.name, type: w.type, quantity: w.quantity })),
    armor: creature.armor.map((a) => ({ name: a.name, type: a.type, quantity: a.quantity })),
    shields: creature.shields.map((s) => ({ name: s.name, type: s.type, quantity: s.quantity })),
    equipment: creature.equipment.map((e) => ({
      name: e.name,
      type: e.type,
      quantity: e.quantity,
    })),
    image_id: creature.imageId,
    image_url: creature.imageUrl,
  };
}
