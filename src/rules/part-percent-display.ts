/**
 * Codex / admin part percent formatters.
 * Kept identical to the previous local copies, including "+0%" and unsigned percents.
 */

/** Format number preserving decimals (no rounding); strip trailing zeros. */
export function formatDecimalPreserve(n: number, maxDecimals = 10): string {
  if (n === 0) return '0';
  const s = n.toFixed(maxDecimals);
  return s.replace(/\.?0+$/, '') || '0';
}

export function formatAdminPartEnergyCost(
  en: number | undefined,
  isPercentage: boolean | undefined,
): string {
  if (en === undefined || en === 0) return '-';
  if (isPercentage) {
    const percentChange = (en - 1) * 100;
    const sign = percentChange >= 0 ? '+' : '';
    return `${sign}${formatDecimalPreserve(percentChange)}%`;
  }
  return formatDecimalPreserve(en);
}

export function baseEnToPercent(backend: number | undefined): string {
  if (backend == null) return '';
  const p = (backend - 1) * 100;
  return formatDecimalPreserve(p);
}

export function formatCodexPartEnergyCost(
  en: number | undefined,
  isPercentage: boolean | undefined,
): string {
  if (en === undefined || en === 0) return '-';
  if (isPercentage) {
    const percentChange = (en - 1) * 100;
    const sign = percentChange >= 0 ? '+' : '';
    return `${sign}${percentChange.toFixed(percentChange % 1 === 0 ? 0 : 1)}%`;
  }
  return String(en);
}
