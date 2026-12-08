import { describe, expect, it } from 'vitest';
import { ABILITY_ORDER } from '@/types';
import { ABILITY_ABBR, ABILITY_DISPLAY_NAMES, ABILITIES_AND_DEFENSES } from '@/lib/game/constants';
import { ABILITY_FILTER_OPTIONS, ABILITY_OPTIONS } from '@/lib/constants/skills';

const DISPLAY_NAMES = [
  'Strength',
  'Vitality',
  'Agility',
  'Acuity',
  'Intelligence',
  'Charisma',
] as const;
const ABBREVIATIONS = ['STR', 'VIT', 'AGI', 'ACU', 'INT', 'CHA'] as const;

describe('shared six-ability catalog', () => {
  it('pins ABILITY_ORDER to the six keys', () => {
    expect(ABILITY_ORDER).toHaveLength(6);
    expect(ABILITY_ORDER[0]).toBe('strength');
    expect(ABILITY_ORDER[1]).toBe('vitality');
    expect(ABILITY_ORDER[2]).toBe('agility');
    expect(ABILITY_ORDER[3]).toBe('acuity');
    expect(ABILITY_ORDER[4]).toBe('intelligence');
    expect(ABILITY_ORDER[5]).toBe('charisma');
  });

  it('pins display names in that order', () => {
    expect(ABILITY_ORDER.map((key) => ABILITY_DISPLAY_NAMES[key])).toEqual([...DISPLAY_NAMES]);
  });

  it('pins abbreviations in that order', () => {
    expect(ABILITY_ORDER.map((key) => ABILITY_ABBR[key])).toEqual([...ABBREVIATIONS]);
  });

  it('pins the first six ABILITIES_AND_DEFENSES entries to the display names', () => {
    expect([...ABILITIES_AND_DEFENSES.slice(0, 6)]).toEqual([...DISPLAY_NAMES]);
  });

  it('pins skill option lists: values, labels, and order', () => {
    expect(ABILITY_OPTIONS.map((option) => option.value)).toEqual([...ABILITY_ORDER]);
    expect(ABILITY_OPTIONS.map((option) => option.label)).toEqual([...ABBREVIATIONS]);
    expect(ABILITY_FILTER_OPTIONS.map((option) => option.value)).toEqual([...ABILITY_ORDER]);
    expect(ABILITY_FILTER_OPTIONS.map((option) => option.label)).toEqual([...DISPLAY_NAMES]);
  });
});
