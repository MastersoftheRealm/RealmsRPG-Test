import { describe, expect, it } from 'vitest';
import {
  baseEnToPercent,
  formatAdminPartEnergyCost,
  formatCodexPartEnergyCost,
  formatDecimalPreserve,
} from './part-percent-display';

function previousAdminFormat(en: number): string {
  const percentChange = (en - 1) * 100;
  const sign = percentChange >= 0 ? '+' : '';
  return `${sign}${formatDecimalPreserve(percentChange)}%`;
}

function previousCodexFormat(en: number): string {
  const percentChange = (en - 1) * 100;
  const sign = percentChange >= 0 ? '+' : '';
  return `${sign}${percentChange.toFixed(percentChange % 1 === 0 ? 0 : 1)}%`;
}

function previousUnsigned(en: number): string {
  return formatDecimalPreserve((en - 1) * 100);
}

describe('part percent formatters keep previous output', () => {
  const samples = [1, 0.875, 1.25, 0.5];

  it('admin signed percent, including +0%', () => {
    expect(formatAdminPartEnergyCost(1, true)).toBe('+0%');
    for (const en of samples) {
      expect(formatAdminPartEnergyCost(en, true)).toBe(previousAdminFormat(en));
    }
  });

  it('codex signed percent, including +0%', () => {
    expect(formatCodexPartEnergyCost(1, true)).toBe('+0%');
    for (const en of samples) {
      expect(formatCodexPartEnergyCost(en, true)).toBe(previousCodexFormat(en));
    }
  });

  it('unsigned baseEnToPercent keeps no sign', () => {
    expect(baseEnToPercent(1)).toBe('0');
    for (const en of samples) {
      expect(baseEnToPercent(en)).toBe(previousUnsigned(en));
      expect(baseEnToPercent(en).startsWith('+')).toBe(false);
    }
  });
});
