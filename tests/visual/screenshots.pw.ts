import { test, expect } from '@playwright/test';
import { VIEWPORTS, THEMES, SCREENSHOT_PAGES, themeInit } from './targets';
import {
  prepareDeterministicScreenshotPage,
  styleguideMobileScreenshotMasks,
} from './screenshot-settle';

const MOBILE_STYLEGUIDE = { name: 'styleguide', path: '/dev/styleguide' } as const;

/**
 * Chromium keeps document.fonts.ready pending until a delayed woff2 finishes,
 * so a delay by itself still passes the old settle. The flake is the other
 * window: ready is already fulfilled while the chip is still on the fallback
 * (status can already read "loaded" with no faces, and check() is true for an
 * unknown family). This opens that window. The font wait must not trust it.
 */
function fulfillFontReadyEarly(): void {
  Object.defineProperty(document.fonts, 'ready', {
    configurable: true,
    get: () => Promise.resolve(),
  });
}

/**
 * Full-page visual baselines across breakpoints x themes for deterministic routes.
 * Run `npm run verify:visual:update` to (re)generate baselines after an intended change.
 */
for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    test.describe(`${vp.name} · ${theme}`, () => {
      test.use({ viewport: { width: vp.width, height: vp.height } });

      for (const pageDef of SCREENSHOT_PAGES) {
        test(pageDef.name, async ({ page, context }) => {
          await context.addInitScript(themeInit(theme), theme);
          await page.goto(pageDef.path, { waitUntil: 'load' });
          await prepareDeterministicScreenshotPage(page, pageDef, vp.name);

          const isMobileStyleguide = pageDef.name === 'styleguide' && vp.name === 'mobile';
          await expect(page).toHaveScreenshot(`${pageDef.name}-${vp.name}-${theme}.png`, {
            fullPage: true,
            ...(isMobileStyleguide ? { mask: styleguideMobileScreenshotMasks(page) } : {}),
          });
        });
      }
    });
  }
}

test.describe('mobile styleguide font settle', () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test('delayed woff2 still settles the Category row on one line', async ({ page, context }) => {
    await context.addInitScript(themeInit('light'), 'light');
    await page.addInitScript(fulfillFontReadyEarly);
    await page.route('**/*.woff2', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      await route.continue();
    });
    await page.goto(MOBILE_STYLEGUIDE.path, { waitUntil: 'domcontentloaded' });
    await prepareDeterministicScreenshotPage(page, MOBILE_STYLEGUIDE, 'mobile');
  });

  test('blocked woff2 fails fast with a font diagnostic', async ({ page, context }) => {
    await context.addInitScript(themeInit('light'), 'light');
    await page.route('**/*.woff2', (route) => route.abort());
    await page.goto(MOBILE_STYLEGUIDE.path, { waitUntil: 'domcontentloaded' });
    const started = Date.now();
    await expect(prepareDeterministicScreenshotPage(page, MOBILE_STYLEGUIDE, 'mobile')).rejects.toThrow(
      /document\.fonts\.status[\s\S]*document\.fonts\.check[\s\S]*font-family[\s\S]*font-weight[\s\S]*FontFace[\s\S]*error/,
    );
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
