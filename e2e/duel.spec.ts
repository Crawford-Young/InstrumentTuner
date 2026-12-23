import { test, expect, type Page } from '@playwright/test'

import { LOOK_MS, press } from './support/duel'
import { resizeTo } from './support/viewport'

declare global {
  interface Window {
    clicksScheduled: number
    clicksCancelled: number
  }
}

async function countClicks(page: Page): Promise<void> {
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
}

test('tap duel runs from setup into a turn', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Duel' }).click()

  // Setup -> start a tap match (tap is default)
  await press(page.getByRole('button', { name: /start match/i }))

  // P1 privacy gate
  await expect(page.getByText(/P1's turn/i)).toBeVisible()
  await press(page.getByRole('button', { name: /ready/i }))

  // Tap four times to submit a tempo
  const tap = page.getByRole('button', { name: /^tap$/i })
  await press(tap)
  for (let i = 1; i < 4; i++) {
    await page.waitForTimeout(120)
    await tap.click()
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

  await page.waitForTimeout(LOOK_MS)
  await page.getByRole('button', { name: /start match/i }).press('Enter')
  await expect(heading).toHaveText("P1's turn")
  await expect(heading).toBeFocused()

  // The next Tab stop is the new screen's first control.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /ready/i })).toBeFocused()
  await page.waitForTimeout(LOOK_MS)
  await page.keyboard.press('Enter')
  await expect(heading).toHaveText('Tap this tempo')
  await expect(heading).toBeFocused()
})

const TAPS_PER_TURN = 4
const BEAT_MS = 500
const DOUBLE_TAP_MS = 120

test('one tap too many does not skip the round result', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Duel' }).click()
  const heading = page.getByRole('heading', { level: 1 })
  const button = (name: RegExp) => page.getByRole('button', { name })
  const tapTurn = async () => {
    await press(button(/ready/i))
    await press(button(/^tap$/i))
    for (let i = 1; i < TAPS_PER_TURN; i++) {
      await page.waitForTimeout(BEAT_MS)
      await button(/^tap$/i).click()
    }
  }

  await press(button(/start match/i))
  await tapTurn()
  await tapTurn()
  await page.waitForTimeout(DOUBLE_TAP_MS)
  // Right on the button: where it comes up depends on the window and on who won.
  await button(/next round/i).click()
  await expect(heading).toHaveText('Round result')
  await expect(heading).toBeFocused()
  await press(button(/next round/i))
  await expect(heading).toHaveText("P1's turn")
})

test('the match is still there after reading a guide, but not after a reload', async ({ page }) => {
  await countClicks(page)
  await page.goto('/')
  const duelTab = page.getByRole('tab', { name: 'Duel' })
  const heading = page.getByRole('heading', { level: 1 })
  await duelTab.click()
  await page.getByRole('button', { name: /guess the bpm/i }).click()
  await press(page.getByRole('button', { name: /start match/i }))
  await press(page.getByRole('button', { name: /ready/i }))
  await press(page.getByRole('button', { name: /submit/i }))
  await press(page.getByRole('button', { name: /ready/i }))
  await press(page.getByRole('button', { name: /listen/i }))

  await page.getByRole('link', { name: 'Guides' }).first().click()
  await expect(page).toHaveURL(/\/guides$/)
  await page.goBack()
  await duelTab.click()
  await expect(heading).toHaveText("P2's turn")
  await press(page.getByRole('button', { name: /ready/i }))
  await expect(page.getByRole('button', { name: 'Listen (1 left)' })).toBeEnabled()
  // Nothing played on its own. Still counted, so this is the same page load.
  expect(await page.evaluate(() => window.clicksScheduled)).toBe(CLICKS_PER_LISTEN)

  await page.reload()
  await duelTab.click()
  await expect(heading).toHaveText('Duel')
})

// Even at 200 BPM, most of the eight clicks are still to come.
const PART_OF_A_LISTEN_MS = 700
const CLICKS_PER_LISTEN = 8

test('leaving mid-turn stops the clicks, keeps the match and does not refund the listen', async ({
  page,
}) => {
  await countClicks(page)
  await page.goto('/')
  await page.getByRole('tab', { name: 'Duel' }).click()
  await page.getByRole('button', { name: /guess the bpm/i }).click()
  await press(page.getByRole('button', { name: /start match/i }))
  await press(page.getByRole('button', { name: /ready/i }))
  await press(page.getByRole('button', { name: /listen/i }))
  await page.waitForTimeout(PART_OF_A_LISTEN_MS)
  expect(await page.evaluate(() => window.clicksScheduled)).toBe(CLICKS_PER_LISTEN)
  expect(await page.evaluate(() => window.clicksCancelled)).toBe(0)

  await page.getByRole('tab', { name: 'Tuner' }).click()
  await expect.poll(() => page.evaluate(() => window.clicksCancelled)).toBeGreaterThan(0)

  await page.getByRole('tab', { name: 'Duel' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("P1's turn")
  await press(page.getByRole('button', { name: /ready/i }))
  await expect(page.getByRole('button', { name: 'Listen (1 left)' })).toBeEnabled()
  // Coming back does not restart them.
  expect(await page.evaluate(() => window.clicksScheduled)).toBe(CLICKS_PER_LISTEN)
})

// Three beats of the metronome at its default 120 BPM.
const METRONOME_BEATS_MS = 1500

test('Listen stops a running metronome; the screens before it do not', async ({ page }) => {
  await countClicks(page)
  await page.goto('/')
  await page.getByRole('tab', { name: 'Metronome' }).click()
  await page.getByRole('button', { name: 'Start metronome' }).click()
  await page.getByRole('tab', { name: 'Duel' }).click()
  await page.getByRole('button', { name: /guess the bpm/i }).click()
  await press(page.getByRole('button', { name: /start match/i }))
  await press(page.getByRole('button', { name: /ready/i }))
  const scheduled = () => page.evaluate(() => window.clicksScheduled)
  const beforeListen = await scheduled()
  await expect.poll(scheduled).toBeGreaterThan(beforeListen)

  await press(page.getByRole('button', { name: /listen/i }))
  await expect(page.getByRole('button', { name: /^Metronome at/ })).toHaveCount(0)
  // The eight beats of the listen are already scheduled; any more would be the metronome's.
  const afterListen = await scheduled()
  await page.waitForTimeout(METRONOME_BEATS_MS)
  expect(await scheduled()).toBe(afterListen)
})

test('the mode hints fit their buttons at 320 px', async ({ page }) => {
  await resizeTo(page, { width: 320, height: 568 })
  await page.goto('/')
  await page.getByRole('tab', { name: 'Duel' }).click()
  for (const name of [/tap the bpm/i, /guess the bpm/i]) {
    const button = page.getByRole('button', { name })
    await expect(button).toBeVisible()
    const overflow = await button.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  }
})
