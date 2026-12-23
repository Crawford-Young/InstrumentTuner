import { test, expect } from '@playwright/test'

declare global {
  interface Window {
    clicksScheduled: number
    clicksCancelled: number
  }
}

test('tap duel runs from setup into a turn', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Duel' }).click()

  // Setup -> start a tap match (tap is default)
  await page.getByRole('button', { name: /start match/i }).click()

  // P1 privacy gate
  await expect(page.getByText(/P1's turn/i)).toBeVisible()
  await page.getByRole('button', { name: /ready/i }).click()

  // Tap four times to submit a tempo
  const tap = page.getByRole('button', { name: /^tap$/i })
  for (let i = 0; i < 4; i++) {
    await tap.click()
    await page.waitForTimeout(120)
  }

  // Advances to P2's turn
  await expect(page.getByText(/P2's turn/i)).toBeVisible()
})

test('focus follows a new Duel screen to its heading', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Duel' }).click()
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText('Duel')
  await expect(page.getByRole('tab', { name: 'Duel' })).toBeFocused()

  await page.getByRole('button', { name: /start match/i }).press('Enter')
  await expect(heading).toHaveText("P1's turn")
  await expect(heading).toBeFocused()

  // The next Tab stop is the new screen's first control.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /ready/i })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading).toHaveText('Tap this tempo')
  await expect(heading).toBeFocused()
})

// Even at 200 BPM, most of the eight clicks are still to come.
const PART_OF_A_LISTEN_MS = 700
const CLICKS_PER_LISTEN = 8

test('leaving mid-turn stops the clicks, keeps the match and does not refund the listen', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.clicksScheduled = 0
    window.clicksCancelled = 0
    const { start, stop } = OscillatorNode.prototype
    OscillatorNode.prototype.start = function (when?: number) {
      window.clicksScheduled++
      start.call(this, when)
    }
    OscillatorNode.prototype.stop = function (when?: number) {
      if (when === undefined) window.clicksCancelled++
      stop.call(this, when)
    }
  })
  await page.goto('/')
  await page.getByRole('tab', { name: 'Duel' }).click()
  await page.getByRole('button', { name: /guess the bpm/i }).click()
  await page.getByRole('button', { name: /start match/i }).click()
  await page.getByRole('button', { name: /ready/i }).click()
  await page.getByRole('button', { name: /listen/i }).click()
  await page.waitForTimeout(PART_OF_A_LISTEN_MS)
  expect(await page.evaluate(() => window.clicksScheduled)).toBe(CLICKS_PER_LISTEN)
  expect(await page.evaluate(() => window.clicksCancelled)).toBe(0)

  await page.getByRole('tab', { name: 'Tuner' }).click()
  await expect.poll(() => page.evaluate(() => window.clicksCancelled)).toBeGreaterThan(0)

  await page.getByRole('tab', { name: 'Duel' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("P1's turn")
  await page.getByRole('button', { name: /ready/i }).click()
  await expect(page.getByRole('button', { name: 'Listen (1 left)' })).toBeEnabled()
  // Coming back does not restart them.
  expect(await page.evaluate(() => window.clicksScheduled)).toBe(CLICKS_PER_LISTEN)
})

test('the mode hints fit their buttons at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  await page.getByRole('tab', { name: 'Duel' }).click()
  for (const name of [/tap the bpm/i, /guess the bpm/i]) {
    const button = page.getByRole('button', { name })
    await expect(button).toBeVisible()
    const overflow = await button.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  }
})
