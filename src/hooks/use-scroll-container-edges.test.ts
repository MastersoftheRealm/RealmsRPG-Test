import { describe, expect, it } from 'vitest';
import { scrollPinnedFooterDivider } from './use-scroll-container-edges';

describe('scrollPinnedFooterDivider', () => {
  it('hides the hairline when the list fits without scrolling', () => {
    expect(
      scrollPinnedFooterDivider({
        hasOverflow: false,
        scrolledFromTop: false,
        scrolledFromBottom: true,
      }),
    ).toBe(false);
  });

  it('shows the hairline when content is clipped above the footer', () => {
    expect(
      scrollPinnedFooterDivider({
        hasOverflow: true,
        scrolledFromTop: false,
        scrolledFromBottom: false,
      }),
    ).toBe(true);
  });

  it('hides the hairline at the scroll end (Marigold-style)', () => {
    expect(
      scrollPinnedFooterDivider({
        hasOverflow: true,
        scrolledFromTop: true,
        scrolledFromBottom: true,
      }),
    ).toBe(false);
  });
});
