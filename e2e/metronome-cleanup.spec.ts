import { test, expect } from '@playwright/test'

declare global {
  interface Window {
    clickStarts: number
  }
}

// Long enough for several beats at the default 120 BPM (one every 500 ms).
const LISTEN_MS = 2000
// Lets the scheduler run a few times, so a leaked one would be caught mid-stride.
const SETTLE_MS = 300

test('leaving the tuner page silences the metronome', async ({ page }) => {
  await page.addInitScript(() => {
    window.clickStarts = 0
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when?: number) {
      window.clickStarts++
      start.call(this, when)
    }
  })
  const clickStarts = () => page.evaluate(() => window.clickStarts)

  await page.goto('/')
  await page.getByRole('tab', { name: 'Metronome' }).click()
  await page.getByRole('button', { name: /^start/i }).click()
  await expect.poll(clickStarts).toBeGreaterThan(1)

  await page.getByRole('link', { name: 'Guides' }).first().click()
  await expect(page).toHaveURL(/\/guides$/)
  await page.waitForTimeout(SETTLE_MS)
  // Still defined, so the navigation was client-side and the count is the same window's.
  const afterLeaving = await clickStarts()
  expect(afterLeaving).toBeGreaterThan(1)

  await page.waitForTimeout(LISTEN_MS)
  expect(await clickStarts()).toBe(afterLeaving)
})
