/** @vitest-environment happy-dom */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  formatArmorConfigCollapsedSummary,
  formatItemCreatorRangeDisplay,
  formatPropertyHeaderCost,
  formatPropertyPerLevelCost,
  propertyPointTotal,
  RARITY_REFERENCE,
  RarityReferenceTable,
} from './item-creator-helpers';

describe('Rarity Reference wording (86e3jww8g)', () => {
  it('names Item Point and shows the written currency ranges', () => {
    render(<RarityReferenceTable currentIP={0} />);
    fireEvent.click(screen.getByRole('button', { name: /Rarity Reference/i }));
    expect(screen.getByText(/Item Point \(IP\) determines rarity/)).toBeTruthy();
    expect(screen.queryByText(/Item Power/)).toBeNull();
    expect(RARITY_REFERENCE.map((row) => row.currencyRange)).toEqual([
      '0–99',
      '100–499',
      '500–1,499',
      '1,500–9,999',
      '10,000–49,999',
      '50,000–99,999',
      '100,000+',
    ]);
    expect(RARITY_REFERENCE.map((row) => row.ipRange)).toEqual([
      '0 – 4',
      '4 – 6',
      '6 – 8',
      '8 – 11',
      '11 – 14',
      '14 – 16',
      '16+',
    ]);
    expect(RARITY_REFERENCE.map((row) => row.baseCost)).toEqual([
      25, 100, 500, 1500, 10000, 50000, 100000,
    ]);
  });
});

describe('item creator range type and armor summary (86e3jww8f)', () => {
  it('names Reach, Ranged, and Thrown beside the distance', () => {
    expect(formatItemCreatorRangeDisplay('melee', 0)).toBe('Melee');
    expect(formatItemCreatorRangeDisplay('reach', 2)).toBe('Reach, 2 spaces');
    expect(formatItemCreatorRangeDisplay('ranged', 16)).toBe('Ranged, 16 spaces');
    expect(formatItemCreatorRangeDisplay('thrown', 3)).toBe('Thrown, 3 spaces');
  });

  it('omits a zero Agility Reduction from the collapsed armor header', () => {
    expect(formatArmorConfigCollapsedSummary(0, 0, 0)).toBe('DR 0, Crit +0');
    expect(formatArmorConfigCollapsedSummary(4, 2, 1)).toBe('DR 4, AGI -2, Crit +1');
    expect(formatArmorConfigCollapsedSummary(1, 0, 3)).not.toContain('AGI -0');
  });

  it('shows Item Point per level when that rate is not zero', () => {
    expect(formatPropertyPerLevelCost('IP', 1)).toBe('IP +1/level');
    expect(formatPropertyPerLevelCost('IP', -0.25)).toBe('IP -0.25/level');
    expect(formatPropertyPerLevelCost('TP', 0)).toBeNull();
    expect(formatPropertyPerLevelCost('C', '0')).toBeNull();
  });
});

describe('negative Item Point on a property card (86e3jww89)', () => {
  it('shows a negative Item Point total and hides zero Training Points and Currency', () => {
    const ip = propertyPointTotal(-0.25, -0.25, 1);
    expect(ip).toBe(-0.5);
    expect(formatPropertyHeaderCost('IP', ip)).toBe('IP: -0.5');
    expect(formatPropertyHeaderCost('IP', -0.25)).toBe('IP: -0.25');
    expect(formatPropertyHeaderCost('TP', 0)).toBeNull();
    expect(formatPropertyHeaderCost('C', 0)).toBeNull();
    expect(formatPropertyPerLevelCost('IP', -0.25)).toBe('IP -0.25/level');
    expect(formatPropertyPerLevelCost('TP', 0)).toBeNull();
    expect(formatPropertyPerLevelCost('C', 0)).toBeNull();
  });
});
