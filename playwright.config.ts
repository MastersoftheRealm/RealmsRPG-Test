import { defineConfig, devices, type Project } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '.env.local'), override: true });

/**
 * Single Playwright config for visual regression, accessibility, and UI audits.
 * ----------------------------------------------------------------------
 * - Spec files use the `*.pw.ts` suffix so Vitest (`*.test.ts` in src/) never picks them up.
 * - Visual screenshot baselines are **Linux-only** (`*-linux.png`). CI (ubuntu-latest) owns
 *   the committed set; `npm run lint` rejects any `*-win32.png` / `*-darwin.png`. Re-baseline
 *   from Linux CI artifacts or a Linux runner — not `--update-snapshots` on Windows/macOS.
 * - Bare `npx playwright test` (no `--project`) runs only the `chromium` project (screenshots +
 *   a11y). Audits and auth require an explicit project, e.g. `npx playwright test --project=auth-chromium`.
 * - Playwright ALWAYS launches `npm run start` (`reuseExistingServer: false`). Run `npm run build` first.
 */
const hasExplicitProject =
  process.argv.some((arg) => arg === '--project' || arg.startsWith('--project=')) ||
  process.env.TEST_WORKER_INDEX !== undefined;

/** When no `--project` is passed, keep Playwright from loading auth/audit specs (still parses testDir). */
const UNScoped_RUN_IGNORE = [
  /auth\.setup\.ts/,
  /auth-screenshots\.pw\.ts/,
  /auth-a11y\.pw\.ts/,
  /shell-creators-audit\.pw\.ts/,
  /site-copy-audit\.pw\.ts/,
  /guided-feat-cards-audit\.pw\.ts/,
  /guided-loadout-audit\.pw\.ts/,
  /chip-unification\.pw\.ts/,
  /responsive-layout\.pw\.ts/,
];

const chromiumProject: Project = {
  name: 'chromium',
  testMatch: /(^|[\\/])(screenshots|a11y)\.pw\.ts$/,
  testIgnore: [/auth-.*\.pw\.ts$/],
  use: { ...devices['Desktop Chrome'] },
};

const allProjects: Project[] = [
  chromiumProject,
  {
    name: 'responsive',
    testMatch: /responsive-layout\.pw\.ts/,
    use: { ...devices['Desktop Chrome'], colorScheme: 'dark' },
    outputDir: '.responsive-layout/test-results',
  },
  {
    name: 'shell-creators-audit',
    testMatch: /shell-creators-audit\.pw\.ts/,
    fullyParallel: false,
    timeout: 180_000,
    outputDir: '.shell-creators-audit/test-results',
    use: { ...devices['Desktop Chrome'] },
  },
  {
    name: 'feat-cards-audit',
    testMatch: /guided-feat-cards-audit\.pw\.ts/,
    fullyParallel: false,
    timeout: 120_000,
    use: { ...devices['Desktop Chrome'] },
  },
  {
    name: 'loadout-audit',
    testMatch: /guided-loadout-audit\.pw\.ts/,
    fullyParallel: false,
    timeout: 120_000,
    use: { ...devices['Desktop Chrome'] },
  },
  {
    name: 'site-copy-audit',
    testMatch: /site-copy-audit\.pw\.ts/,
    fullyParallel: false,
    timeout: 120_000,
    use: { ...devices['Desktop Chrome'] },
  },
  {
    name: 'chip-unification',
    testMatch: /chip-unification\.pw\.ts/,
    use: { ...devices['Desktop Chrome'] },
  },
  {
    name: 'auth-setup',
    testMatch: /auth\.setup\.ts/,
  },
  {
    name: 'auth-chromium',
    testMatch: /auth-(screenshots|a11y)\.pw\.ts/,
    dependencies: ['auth-setup'],
    use: {
      ...devices['Desktop Chrome'],
      storageState: 'tests/visual/.auth/user.json',
    },
  },
];

export default defineConfig({
  testDir: './tests/visual',
  ...(!hasExplicitProject ? { testIgnore: UNScoped_RUN_IGNORE } : {}),
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  ...(process.env.CI ? { workers: 2 } : {}),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  timeout: 60_000,
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.02,
      animations: 'disabled',
      scale: 'css',
    },
  },
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
    ...devices['Desktop Chrome'],
  },
  projects: hasExplicitProject ? allProjects : [chromiumProject],
  webServer: {
    command: 'npm run start',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
