import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { THEMES, A11Y_PAGES, themeInit } from './targets';
import { keyFor, loadBaseline } from './a11y-ratchet';

/**
 * Automated accessibility scan (axe-core) across themes. Catches ~30-40% of WCAG
 * issues (the rule-checkable ones) — notably color-contrast, names/labels, ARIA.
 * Ratcheted: fails only on NEW violations vs the committed baseline.
 */
test.describe('accessibility', () => {
  for (const theme of THEMES) {
    for (const path of A11Y_PAGES) {
      test(`${path} [${theme}]`, async ({ page, context }) => {
        await context.addInitScript(themeInit(theme), theme);
        await page.goto(path, { waitUntil: 'load' });
        await page.evaluate(() => (document as Document).fonts?.ready);

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
          .analyze();

        const ruleIds = [...new Set(results.violations.map((v) => v.id))].sort();
        const keys = ruleIds.map((id) => keyFor(path, theme, id));

        const baseline = loadBaseline();
        const newViolations = keys.filter((k) => !baseline.has(k));
        const details = results.violations
          .filter((v) => newViolations.includes(keyFor(path, theme, v.id)))
          .map((v) => `  [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} node(s))`)
          .join('\n');

        expect(
          newViolations,
          `Accessibility violations on ${path} [${theme}]:\n${details}`,
        ).toEqual([]);
      });
    }
  }
});

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function seedLegacyGuestCharacter(
  page: import('@playwright/test').Page,
  character: { id: string; name: string; portrait?: string },
) {
  await page.addInitScript(({ id, name, portrait }) => {
    const now = '2026-12-01T00:00:00.000Z';
    localStorage.setItem(
      'realms_guest_characters',
      JSON.stringify([{ id, name, level: 1, updatedAt: now }]),
    );
    localStorage.setItem(
      `realms_character_${id}`,
      JSON.stringify({
        id,
        name,
        level: 1,
        abilities: {
          strength: 0,
          vitality: 0,
          agility: 0,
          acuity: 0,
          intelligence: 0,
          charisma: 0,
        },
        visibility: 'private',
        createdAt: now,
        updatedAt: now,
        ...(portrait ? { portrait } : {}),
      }),
    );
  }, character);
}

test.describe('guest-local IndexedDB', () => {
  test('imports a guest character, survives reload, and stores records in realms-guest', async ({
    page,
  }) => {
    const id = 'local-idb-reload-1';
    await seedLegacyGuestCharacter(page, { id, name: 'IDB Reload Hero' });
    await page.goto('/characters', { waitUntil: 'load' });
    await expect(page.getByText('IDB Reload Hero')).toBeVisible();

    const imported = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('realms-guest', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const row = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction('records', 'readonly');
        const request = tx.objectStore('records').get('character:local-idb-reload-1');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return row as { name?: string } | undefined;
    });
    expect(imported?.name).toBe('IDB Reload Hero');

    await page.reload({ waitUntil: 'load' });
    await expect(page.getByText('IDB Reload Hero')).toBeVisible();
  });

  test('revokes a portrait object URL when the guest character is deleted', async ({ page }) => {
    const id = 'local-idb-portrait-1';
    await seedLegacyGuestCharacter(page, {
      id,
      name: 'IDB Portrait Hero',
      portrait: TINY_PNG,
    });
    await page.goto('/characters', { waitUntil: 'load' });
    await expect(page.getByText('IDB Portrait Hero')).toBeVisible();

    const blobUrl = await page.evaluate(() => {
      const image = document.querySelector('img[src^="blob:"]');
      return image?.getAttribute('src') ?? null;
    });
    expect(blobUrl).toMatch(/^blob:/);

    await page.getByRole('button', { name: 'Delete IDB Portrait Hero' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('IDB Portrait Hero')).toHaveCount(0);

    const revoked = await page.evaluate(async (url) => {
      try {
        const response = await fetch(url);
        return !response.ok;
      } catch {
        return true;
      }
    }, blobUrl);
    expect(revoked).toBe(true);
  });

  test('replays a pagehide journal that is newer than the IndexedDB row', async ({ page }) => {
    const id = 'local-idb-journal-1';
    await seedLegacyGuestCharacter(page, { id, name: 'IDB Journal Hero' });
    await page.goto('/characters', { waitUntil: 'load' });
    await expect(page.getByText('IDB Journal Hero')).toBeVisible();

    await page.evaluate((characterId) => {
      localStorage.setItem(
        `realms_guest_flush:${characterId}`,
        JSON.stringify({
          kind: 'character',
          document: {
            id: characterId,
            name: 'IDB Journal Replay',
            level: 1,
            abilities: {
              strength: 0,
              vitality: 0,
              agility: 0,
              acuity: 0,
              intelligence: 0,
              charisma: 0,
            },
            visibility: 'private',
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2099-01-01T00:00:00.000Z',
          },
        }),
      );
    }, id);

    await page.reload({ waitUntil: 'load' });
    await expect(page.getByText('IDB Journal Replay')).toBeVisible();
  });
});
