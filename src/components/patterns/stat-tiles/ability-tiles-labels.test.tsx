import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AbilityScoreEditor } from '@/components/creator/ability-score-editor';
import { AbilityStatTile } from '@/components/character-sheet/ability-stat-tile';
import { AbilityScoreGrid } from '@/components/patterns/list/ability-score-grid';
import type { Abilities } from '@/types';

const ab: Abilities = {
  strength: 1,
  vitality: 0,
  agility: 2,
  acuity: 0,
  intelligence: -1,
  charisma: 0,
};

const FULL_NAMES = ['Strength', 'Vitality', 'Agility', 'Acuity', 'Intelligence', 'Charisma'];
const SHORT_NAMES = ['STR', 'VIT', 'AGI', 'ACU', 'INT', 'CHA'];

function orderOf(html: string, tokens: string[]): number[] {
  return tokens.map((token) => html.indexOf(token));
}

describe('ability tile render lock', () => {
  it('locks AbilityScoreGrid display names, uppercase treatment, and grid classes', () => {
    const html = renderToStaticMarkup(<AbilityScoreGrid abilities={ab} mode="display" />);
    expect(html).toContain('uppercase');
    expect(html).toContain('gap-2.5');
    expect(html).toContain('lg:grid-cols-6');
    for (const name of FULL_NAMES) expect(html).toContain(name);
    const positions = orderOf(html, FULL_NAMES);
    expect(positions.every((index) => index >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('locks AbilityStatTile full name, roll control, and sheet tile class', () => {
    const html = renderToStaticMarkup(
      <AbilityStatTile
        ability="strength"
        abilities={ab}
        showSpendControls={false}
        showTempControls={false}
        showEditControls={false}
        maxAbility={10}
        abilityRemaining={0}
      />,
    );
    expect(html).toContain('Strength');
    expect(html).toContain('data-roll-trigger');
    expect(html).toContain('Roll Strength');
    expect(html).toContain(
      'flex h-full min-w-0 flex-col items-center justify-start gap-2 px-2.5 py-3 rounded-xl border',
    );
  });

  it('locks compact AbilityScoreEditor short names, shared creator grid, and point block', () => {
    const html = renderToStaticMarkup(
      <AbilityScoreEditor abilities={ab} totalPoints={10} onAbilityChange={() => {}} compact />,
    );
    expect(html).toContain('gap-1.5');
    expect(html).toContain('Remaining');
    for (const name of SHORT_NAMES) expect(html).toContain(name);
    const positions = orderOf(html, SHORT_NAMES);
    expect(positions.every((index) => index >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });
});
