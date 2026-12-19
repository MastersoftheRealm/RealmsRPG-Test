import { describe, expect, it } from 'vitest';
import { FOOTER_COPY } from '@/lib/constants/site-copy';

describe('footer Create column (86e3jyh5d)', () => {
  it('lists Creature Creator and Species Creator with correct hrefs', () => {
    const labels = FOOTER_COPY.groups.create.links.map((l) => l.label);
    expect(labels).toContain('Creature Creator');
    expect(labels).toContain('Species Creator');
    expect(FOOTER_COPY.groups.create.links.some((l) => l.href === '/creature-creator')).toBe(true);
    expect(FOOTER_COPY.groups.create.links.some((l) => l.href === '/species-creator')).toBe(true);
  });
});

describe('footer Learn column (1dfe8wf68ep)', () => {
  it('lists Help at /help', () => {
    expect(
      FOOTER_COPY.groups.learn.links.some((l) => l.href === '/help' && l.label === 'Help'),
    ).toBe(true);
  });
});
