/// <reference types="node" />
import { defineConfig, devices } from '@playwright/test';

const STUDIO_SHOTS_DIR = '.playwright/studio-shots';

export default defineConfig({
  testDir: './tests/studio',
  testMatch: /creature-creator\.studio\.pw\.ts/,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 180_000,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  outputDir: '.playwright/studio-test-results',
  use: {
    baseURL: 'http://localhost:3001',
    ...devices['Desktop Chrome'],
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'REALMS_DISABLE_PUBLIC_SUPABASE=1 npm run dev -- -p 3001',
    url: 'http://localhost:3001/dev/studio/creature-creator',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});

export { STUDIO_SHOTS_DIR };
