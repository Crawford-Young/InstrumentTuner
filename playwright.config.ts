import { defineConfig, devices } from '@playwright/test'

// Port is configurable so concurrent sessions can run e2e on a fresh port without
// reusing another session's dev server. E2E_BASE_URL overrides both, so the same
// specs can run against a live deployment instead of a local server.
const PORT = process.env.PORT ?? '3002'
const BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`

// Tests that set the browser's text size or drag a finger, which only Chromium's DevTools
// protocol can do.
const DEVTOOLS_ONLY = /@devtools/
// Playwright cannot emulate a phone in Firefox (`isMobile`).
const PHONE_SPECS = /(phone-\w+|large-text|touch-layout|tunings|header-focus)\.spec\.ts$/

// One retry absorbs a Turbopack dev-server race: concurrent first-compiles of the
// MDX guide routes intermittently 500 ("Unexpected end of JSON input") on cold
// in-process cache. Dev-only — prod prerenders these routes. A retried test runs
// alone, which is exactly the condition under which the route compiles cleanly.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: 1,
  reporter: 'html',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, grepInvert: DEVTOOLS_ONLY },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      grepInvert: DEVTOOLS_ONLY,
      testIgnore: PHONE_SPECS,
    },
  ],
  webServer: {
    command: `pnpm dev --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
  },
})
