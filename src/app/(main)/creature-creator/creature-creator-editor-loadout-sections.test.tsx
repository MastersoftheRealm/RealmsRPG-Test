// @vitest-environment happy-dom

import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TechniquePart } from '@/hooks/codex-types';
import { PART_IDS } from '@/lib/id-constants';
import { initialState } from './creature-creator-constants';
import { CreatureCreatorEditorLoadoutSections } from './creature-creator-editor-loadout-sections';
import type { CreatureCreatorStatsSlice } from './creature-creator-editor';
import type { CreatureState } from './creature-creator-types';

const noAttackPart: TechniquePart = {
  id: String(PART_IDS.NO_ATTACK),
  name: 'No Attack',
  description: '',
  category: 'Attack',
  base_en: 0,
  base_tp: 0,
};

vi.mock('@/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks')>();
  return {
    ...actual,
    useTechniqueParts: () => ({ data: [noAttackPart], isLoading: false }),
  };
});

const stats: CreatureCreatorStatsSlice = {
  maxProficiencyPoints: 2,
  hePool: 10,
  maxHealth: 10,
  maxEnergy: 10,
  abilityPoints: 0,
  resistanceFeatCost: 0,
  weaknessFeatCost: 0,
  immunityFeatCost: 0,
  conditionImmunityFeatCost: 0,
  featSpent: 0,
  featPoints: 0,
  featRemaining: 0,
  currencyRemaining: 0,
  currency: 0,
  currencySpent: 0,
  speed: 30,
  evasion: 10,
};

const noop = () => {};

function loadoutProps(creature: CreatureState) {
  return {
    creature,
    stats,
    featsSummary: '',
    powersSummary: '1 power',
    techniquesSummary: '1 technique',
    armamentsSummary: '',
    featSort: { col: 'name', dir: 1 as const },
    onFeatSort: noop,
    sortedFeats: [],
    armamentSort: { col: 'name', dir: 1 as const },
    onArmamentSort: noop,
    sortedArmaments: [],
    updateCreature: noop,
    onCreatureFeatLevelChange: noop,
    onRemoveFeat: noop,
    onTogglePowerInnate: noop,
    onRemovePower: noop,
    onRemoveTechnique: noop,
    onRemoveArmament: noop,
    onOpenFeatModal: noop,
    onOpenPowerModal: noop,
    onOpenTechniqueModal: noop,
    onOpenArmamentModal: noop,
  };
}

function expandSection(label: 'Powers' | 'Techniques') {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`Expand ${label}`, 'i') }));
}

function factValueInRow(row: HTMLElement, factLabel: 'Energy' | 'Training Pts'): string {
  const group = within(row).getByText(`${factLabel}:`).closest('.flex.items-center.gap-1');
  expect(group).toBeTruthy();
  const valueSpan = group!.querySelector('span:last-child');
  return valueSpan?.textContent ?? '';
}

function rowByItemName(itemName: string): HTMLElement {
  const row = screen.getByText(itemName).closest('[data-glr-row]');
  expect(row).toBeTruthy();
  return row as HTMLElement;
}

describe('CreatureCreatorEditorLoadoutSections grid columns', () => {
  it('counts floored innate Energy in the remaining budget (saved energy 0 → 26 / 27)', () => {
    const creature: CreatureState = {
      ...initialState,
      level: 5,
      martialProficiency: 0,
      powerProficiency: 1,
      enablePowers: true,
      powers: [
        {
          id: 'innate-zero',
          name: 'Fey Polymorph',
          energy: 0,
          innate: true,
          action: 'Action',
          duration: '-',
          range: '-',
          area: '-',
          damage: '-',
        },
      ],
    };
    render(<CreatureCreatorEditorLoadoutSections {...loadoutProps(creature)} />);
    expandSection('Powers');
    expect(screen.getByText(/Innate Energy:\s*26\s*\/\s*27/)).toBeTruthy();
  });

  it('shows 1 EN for a saved power snapshot with energy 0 (Fey Polymorph regression)', () => {
    const creature: CreatureState = {
      ...initialState,
      enablePowers: true,
      powers: [
        {
          id: 'pwr-1',
          name: 'Fey Polymorph',
          energy: 0,
          action: 'Action',
          duration: '-',
          range: '-',
          area: '-',
          damage: '-',
        },
      ],
    };
    render(<CreatureCreatorEditorLoadoutSections {...loadoutProps(creature)} />);
    expandSection('Powers');
    expect(factValueInRow(rowByItemName('Fey Polymorph'), 'Energy')).toBe('1');
  });

  it('shows 1 EN for a saved technique snapshot with energy 0', () => {
    const creature: CreatureState = {
      ...initialState,
      enableTechniques: true,
      techniques: [
        {
          id: 'tech-1',
          name: 'Stored Zero EN',
          energy: 0,
          tp: 0,
          action: 'Action',
          weapon: '-',
          damage: '-',
        },
      ],
    };
    render(<CreatureCreatorEditorLoadoutSections {...loadoutProps(creature)} />);
    expandSection('Techniques');
    expect(factValueInRow(rowByItemName('Stored Zero EN'), 'Energy')).toBe('1');
  });

  it('shows stored TP 2 for unpriced technique snapshot (Disarm regression)', () => {
    const creature: CreatureState = {
      ...initialState,
      enableTechniques: true,
      techniques: [
        {
          id: 'disarm',
          name: 'Disarm',
          energy: 1,
          tp: 2,
          action: 'Action',
          weapon: '-',
          damage: '-',
          parts: [],
        },
      ],
    };
    render(<CreatureCreatorEditorLoadoutSections {...loadoutProps(creature)} />);
    expandSection('Techniques');
    expect(factValueInRow(rowByItemName('Disarm'), 'Training Pts')).toBe('2');
  });
});