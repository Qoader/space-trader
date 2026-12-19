import { defineConfig, devices } from '@playwright/test';

const url = 'http://127.0.0.1:4173/space-trader/';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'list' : 'html',
  expect: { timeout: 10_000 },
  use: { baseURL: url, trace: 'retain-on-failure' },
  webServer: {
    command: 'pnpm build && pnpm preview --host 127.0.0.1 --strictPort',
    url,
    reuseExistingServer: !process.env.CI
  },
  // Mobile first: the phone profile is the primary target, desktop is a sanity check.
  projects: [
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } }
  ]
});
