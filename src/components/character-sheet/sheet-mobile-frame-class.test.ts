import { describe, expect, it } from 'vitest';
import { CHARACTER_SHEET_MOBILE_FRAME_CLASSNAME } from './character-sheet-body';

/**
 * CSS-only short-viewport header/dock pins retired to Playwright follow-up
 * https://app.clickup.com/t/1dfe8wf6bp8
 */
describe('character sheet mobile frame class (86e3jwker)', () => {
  it('locks the sheet column height below md using site header offset', () => {
    expect(CHARACTER_SHEET_MOBILE_FRAME_CLASSNAME).toContain(
      'calc(100svh-var(--sheet-site-header-offset,5rem))',
    );
    expect(CHARACTER_SHEET_MOBILE_FRAME_CLASSNAME).toContain('character-sheet-mobile-frame');
  });
});
