import { defineConfig, devices } from '@playwright/test'

import { APP_PORT, APP_URL, DEPLOYMENT, MAX_SITES } from './e2e-offline/support/app'

const BUILD_AND_START_MS = 300_000

// The service worker needs hashed files, which `next dev` does not have, so these specs run
// against a production build. They live outside e2e/, where the default config looks.
export default defineConfig({
  testDir: './e2e-offline',
  outputDir: './test-results/offline',
  fullyParallel: true,
  workers: MAX_SITES,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
  webServer: {
    command: `pnpm build && pnpm start --port ${APP_PORT}`,
    url: APP_URL,
    env: { NEXT_DEPLOYMENT_ID: DEPLOYMENT },
    timeout: BUILD_AND_START_MS,
    // A server that is already there could be an older build.
    reuseExistingServer: false,
  },
})
