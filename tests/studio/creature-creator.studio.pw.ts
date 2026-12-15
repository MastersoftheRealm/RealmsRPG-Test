import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const STUDIO_PATH = '/dev/studio/creature-creator';
const SHOTS_DIR = path.join(process.cwd(), '.playwright', 'studio-shots');

const requestHosts = new Set<string>();
let apiNetworkCount = 0;

test.describe('creature creator studio', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
  });

  test.beforeEach(async ({ page }) => {
    requestHosts.clear();
    apiNetworkCount = 0;
    await page.route('https://va.vercel-scripts.com/**', (route) => route.abort());
    page.on('request', (req) => {
      const url = new URL(req.url());
      requestHosts.add(url.host);
      if (url.pathname.startsWith('/api/')) apiNetworkCount += 1;
    });
  });

  async function waitLoaded(page: import('@playwright/test').Page) {
    await page.goto(STUDIO_PATH);
    await expect(page.getByLabel('Name')).toHaveValue('STUDIO SAMPLE', { timeout: 120_000 });
  }

  test('sample, reset, variants, probe, skills, hosts', async ({ page }) => {
    await waitLoaded(page);

    await page.getByLabel('Name').fill('STUDIO EDIT');
    await page.goto(`${STUDIO_PATH}?v=a`);
    await expect(page.getByLabel('Name')).toHaveValue('STUDIO EDIT');
    await expect(page.getByText('STUDIO VARIANT A PLACEHOLDER')).toBeVisible();
    await expect(page.getByText('STUDIO VARIANT B PLACEHOLDER')).toHaveCount(0);

    await page.goto(`${STUDIO_PATH}?v=b`);
    const html = await page.content();
    expect(html).toContain('STUDIO VARIANT B PLACEHOLDER');
    expect(html).not.toContain('STUDIO VARIANT A PLACEHOLDER');

    await page.goto(STUDIO_PATH);
    await page.getByLabel('Name').fill('STUDIO EDIT');
    await page.locator('#studio-reset').click();
    await expect(page.getByLabel('Name')).toHaveValue('STUDIO SAMPLE');

    const skills = await page.evaluate(async () => {
      const res = await fetch('/api/codex?collection=skills');
      return res.json() as Promise<{ skills: Array<{ id: string }> }>;
    });
    expect(skills.skills[0]?.id).toBe('1');

    const probe = await page.evaluate(async () => {
      const res = await fetch('/api/studio-probe');
      const json = await res.json();
      return { status: res.status, json, header: res.headers.get('x-studio-fake') };
    });
    expect(probe.status).toBe(404);
    expect(probe.json).toEqual({ error: 'STUDIO FAKE 404' });
    expect(probe.header).toBe('1');

    const supabaseHits = [...requestHosts].filter((h) => h.includes('supabase.co'));
    expect(supabaseHits).toEqual([]);

    for (const host of requestHosts) {
      expect(host.endsWith('.supabase.co'), `supabase host ${host}`).toBe(false);
      expect(
        host === 'localhost:3001' || host === '127.0.0.1:3001' || host === 'va.vercel-scripts.com',
        `unexpected host ${host}`,
      ).toBe(true);
    }

    expect(apiNetworkCount).toBe(0);

    await page.goto(STUDIO_PATH);
    await expect(page.getByTestId('studio-stat-block-current')).toBeVisible({ timeout: 30_000 });
    const statSection = page.getByTestId('studio-stat-block-section');
    await expect(statSection.getByText('Health', { exact: true })).toBeVisible();
    await expect(statSection.getByText('Energy', { exact: true })).toBeVisible();

    await page.getByTestId('studio-sbv-link-a').click();
    await expect(page).toHaveURL(/sbv=a/);
    await expect(page.getByText('STUDIO VARIANT A')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('studio-stat-block-variant-a').getByText('Health', { exact: true })).toBeVisible();

    await page.getByTestId('studio-sbv-link-b').click();
    await expect(page).toHaveURL(/sbv=b/);
    await expect(page.getByText('STUDIO VARIANT B')).toBeVisible({ timeout: 30_000 });

    await page.getByTestId('studio-sbv-link-current').click();
    await page.getByLabel('Name').fill('STUDIO EDIT');
    await expect(page.getByTestId('studio-stat-block-section')).toContainText('STUDIO EDIT', {
      timeout: 5_000,
    });
  });

  test('current summary has no studio placeholder line', async ({ page }) => {
    await waitLoaded(page);
    await expect(page.getByText('STUDIO VARIANT A PLACEHOLDER')).toHaveCount(0);
    await expect(page.getByText('STUDIO VARIANT B PLACEHOLDER')).toHaveCount(0);
  });

  test('screenshots summary and stat block', async ({ page }) => {
    const variants = [
      { q: '', tag: 'current' },
      { q: '?v=current&sbv=current', tag: 'current-full' },
      { q: '?v=a&sbv=a', tag: 'a' },
      { q: '?v=b&sbv=b', tag: 'b' },
    ] as const;

    for (const { q, tag } of variants) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${STUDIO_PATH}${q === '' ? '' : q}`);
      await expect(page.getByLabel('Name')).toHaveValue('STUDIO SAMPLE', { timeout: 120_000 });
      await page.screenshot({
        path: path.join(SHOTS_DIR, `summary-${tag}-1280.png`),
        fullPage: true,
      });

      await page.setViewportSize({ width: 375, height: 812 });
      await page.screenshot({
        path: path.join(SHOTS_DIR, `summary-${tag}-375.png`),
        fullPage: true,
      });
    }

    const sbVariants = [
      { sbv: 'current', tag: 'current' },
      { sbv: 'a', tag: 'a' },
      { sbv: 'b', tag: 'b' },
    ] as const;

    for (const { sbv, tag } of sbVariants) {
      const q = sbv === 'current' ? '?sbv=current' : `?sbv=${sbv}`;
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${STUDIO_PATH}${q}`);
      await expect(page.getByTestId('studio-stat-block-section')).toBeVisible({
        timeout: 120_000,
      });
      await page.locator('[data-testid="studio-stat-block-section"]').screenshot({
        path: path.join(SHOTS_DIR, `statblock-${tag}-1280.png`),
      });

      await page.setViewportSize({ width: 375, height: 812 });
      await page.locator('[data-testid="studio-stat-block-section"]').screenshot({
        path: path.join(SHOTS_DIR, `statblock-${tag}-375.png`),
      });
    }
  });
});
