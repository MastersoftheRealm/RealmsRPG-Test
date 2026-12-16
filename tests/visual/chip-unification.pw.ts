import { test, expect } from '@playwright/test';
import { THEMES, themeInit } from './targets';

/**
 * Expanded GridListRow rows on the styleguide. Column text is one visible div; name and description are exact.
 */
for (const theme of THEMES) {
  test(`chip unification expanded rows · ${theme}`, async ({ page, context }) => {
    await context.addInitScript(themeInit(theme), theme);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/dev/styleguide#chip-unification-rows', { waitUntil: 'load' });
    await page.evaluate(() => (document as Document).fonts?.ready);
    await page.waitForTimeout(350);

    const featRow = page.getByTestId('chip-unification-feat-row');
    await featRow.scrollIntoViewIfNeeded();
    const featCombat = featRow.locator('div:visible', { hasText: /^Combat$/ });
    await expect(featCombat).toHaveCount(1);
    await expect(featCombat).toBeVisible();
    await expect(featRow.getByText('Power Strike', { exact: true })).toBeVisible();
    await expect(
      featRow.getByText(
        'When you hit with a melee weapon attack, you can expend energy to deal extra damage.',
        { exact: true },
      ),
    ).toBeVisible();

    const powerRow = page.getByTestId('chip-unification-power-row');
    await powerRow.scrollIntoViewIfNeeded();
    const powerAction = powerRow.locator('div:visible', { hasText: /^Basic Action$/ });
    await expect(powerAction).toHaveCount(1);
    await expect(powerAction).toBeVisible();
    await expect(powerRow.getByText('Flame Burst', { exact: true })).toBeVisible();
    await expect(
      powerRow.getByText('A burst of fire erupts from your hands, scorching foes in a line.', {
        exact: true,
      }),
    ).toBeVisible();
  });
}
