import { describe, expect, it } from 'vitest';

/**
 * Dark sheet RollButton CSS selector pins retired to Playwright follow-up
 * https://app.clickup.com/t/1dfe8wf6bp8
 */

function relativeLuminance(hex: string): number {
  const h = hex.replace('#', '');
  const channels = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('dark sheet roll button token contrast (86e3jwkem)', () => {
  it('meets WCAG AA for text on dark success and danger roll fills', () => {
    expect(contrastRatio('#f9f9f9', '#055745')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#f9f9f9', '#991b1b')).toBeGreaterThanOrEqual(4.5);
  });
});
