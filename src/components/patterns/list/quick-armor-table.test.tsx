import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuickArmorTable, type QuickArmamentItem } from './quick-armaments-sections';

function renderArmorRow(item: QuickArmamentItem): string {
  return renderToStaticMarkup(
    <QuickArmorTable items={[item]} evasion={10} filterEquipped={false} showHeader={false} />,
  );
}

function metricCells(html: string): [string, string] {
  const cells = [...html.matchAll(/<td[^>]*font-mono[^>]*>([^<]*)<\/td>/g)].map((m) => m[1] ?? '');
  expect(cells.length).toBeGreaterThanOrEqual(2);
  return [cells[0]!, cells[1]!];
}

describe('QuickArmorTable armor stats', () => {
  it('(i) uses property crit bonus when scalar is present on the item', () => {
    const [dr, crit] = metricCells(
      renderArmorRow({
        name: 'Chain',
        equipped: true,
        armorValue: 3,
        properties: [{ name: 'Critical Range +1', op_1_lvl: 0 }],
      }),
    );
    expect(dr).toBe('3');
    expect(crit).toBe('21');
  });

  it('(ii) reads library criticalRangeIncrease when the item has no crit property', () => {
    const [dr, crit] = metricCells(
      renderArmorRow({
        name: 'Chain',
        equipped: true,
        armorValue: 3,
        properties: [],
        libraryItem: { criticalRangeIncrease: 1 },
      }),
    );
    expect(dr).toBe('3');
    expect(crit).toBe('21');
  });

  it('(iii) keeps stored armorValue 0 instead of falling back to the DR property', () => {
    const [dr] = metricCells(
      renderArmorRow({
        name: 'Padded',
        equipped: true,
        armorValue: 0,
        properties: [{ name: 'Damage Reduction', op_1_lvl: 2 }],
      }),
    );
    expect(dr).toBe('0');
  });

  it('reads string property names for DR and Crit threshold (evasion 10)', () => {
    const [drOnly] = metricCells(
      renderArmorRow({
        name: 'Leather',
        equipped: true,
        properties: ['Damage Reduction'],
      }),
    );
    expect(drOnly).toBe('1');

    const [, critOnly] = metricCells(
      renderArmorRow({
        name: 'Mail',
        equipped: true,
        properties: ['Critical Range +1'],
      }),
    );
    expect(critOnly).toBe('21');

    const [drLib] = metricCells(
      renderArmorRow({
        name: 'Hide',
        equipped: true,
        properties: [],
        libraryItem: { properties: ['Damage Reduction'] },
      }),
    );
    expect(drLib).toBe('1');
  });

  it('(iv) prefers item armorValue over libraryItem damageReduction', () => {
    const [dr] = metricCells(
      renderArmorRow({
        name: 'Layered',
        equipped: true,
        armorValue: 5,
        properties: [],
        libraryItem: { damageReduction: 3 },
      }),
    );
    expect(dr).toBe('5');
  });
});
