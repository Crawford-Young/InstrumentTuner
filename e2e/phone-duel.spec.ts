import { test, expect, type Page } from '@playwright/test'

import { DEFAULT_FONT_PX, fontSizeTag, setBrowserFontSize } from './support/browser-font-size'
import { LOOK_MS, press } from './support/duel'
import { resizeTo } from './support/viewport'

test.use({ hasTouch: true, isMobile: true })

const LARGE_FONT_PX = 24
const HUGE_FONT_PX = 32
const P1_GUESS = 120
const P2_GUESS = 200

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const button = (page: Page, name: RegExp) => page.getByRole('button', { name })

async function openDuel(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Metronome' }).click()
  await expect(heading(page)).toHaveText('Metronome')
  // Every target is now 120 BPM, so P1 wins both rounds and the match with them. The page needs
  // real random numbers to load, and reads this one on the next tab change.
  await page.evaluate(() => {
    Math.random = () => 0.5
  })
  await page.getByRole('tab', { name: 'Duel' }).click()
  await expect(heading(page)).toHaveText('Duel')
}

/** Play from setup to setup, stopping at every screen on the way. */
async function playMatch(page: Page, onScreen: (title: string) => Promise<void>): Promise<void> {
  const arriveAt = async (title: string): Promise<void> => {
    await expect(heading(page)).toHaveText(title)
    await expect(heading(page)).toBeFocused()
    await onScreen(title)
  }
  const playRound = async (): Promise<void> => {
    for (const [player, guess] of [
      ['P1', P1_GUESS],
      ['P2', P2_GUESS],
    ] as const) {
      await arriveAt(`${player}'s turn`)
      await press(button(page, /ready/i), 'tap')
      await arriveAt('Guess the tempo')
      await page.getByRole('slider', { name: 'Your guess' }).fill(String(guess))
      await press(button(page, /submit/i), 'tap')
    }
  }

  await button(page, /guess the bpm/i).tap()
  await press(button(page, /start match/i), 'tap')
  await playRound()
  await arriveAt('Round result')
  await press(button(page, /next round/i), 'tap')
  await playRound()
  await arriveAt('Match over')
  await press(button(page, /exit/i), 'tap')
  await arriveAt('Duel')
}

for (const { width, height, fontSize } of [
  { width: 320, height: 454, fontSize: DEFAULT_FONT_PX },
  { width: 667, height: 331, fontSize: DEFAULT_FONT_PX },
  { width: 390, height: 664, fontSize: LARGE_FONT_PX },
  { width: 320, height: 568, fontSize: HUGE_FONT_PX },
  { width: 667, height: 331, fontSize: HUGE_FONT_PX },
]) {
  test(
    `every new screen shows its heading below the header at ${width}x${height}, ${fontSize}px text`,
    { tag: fontSizeTag(fontSize) },
    async ({ page }) => {
      await resizeTo(page, { width, height })
      await setBrowserFontSize(page, fontSize)
      await openDuel(page)
      await playMatch(page, async (title) => {
        const titleBox = (await heading(page).boundingBox())!
        const header = (await page.locator('header').boundingBox())!
        expect(titleBox.y, title).toBeGreaterThanOrEqual(header.y + header.height)
        expect(titleBox.y + titleBox.height, title).toBeLessThanOrEqual(height)
      })
    },
  )
}

const TAPS_PER_TURN = 4
const BEAT_MS = 500
const DOUBLE_TAP_MS = 120

/** Two quick taps on the spot where the button is now. */
async function doubleTap(page: Page, name: RegExp): Promise<void> {
  const { x, y, width: w, height: h } = (await button(page, name).boundingBox())!
  const tap = () => page.touchscreen.tap(x + w / 2, y + h / 2)
  await tap()
  await page.waitForTimeout(DOUBLE_TAP_MS)
  await tap()
}

for (const { width, height } of [
  { width: 390, height: 664 },
  { width: 320, height: 568 },
]) {
  test(`a double tap skips no screen at ${width}x${height}`, async ({ page }) => {
    await resizeTo(page, { width, height })
    await openDuel(page)
    const tapTurn = async (): Promise<void> => {
      await press(button(page, /ready/i), 'tap')
      await press(button(page, /^tap$/i), 'tap')
      for (let i = 2; i < TAPS_PER_TURN; i++) {
        await page.waitForTimeout(BEAT_MS)
        await button(page, /^tap$/i).tap()
      }
      await page.waitForTimeout(BEAT_MS)
      await doubleTap(page, /^tap$/i)
    }

    await page.waitForTimeout(LOOK_MS)
    await doubleTap(page, /start match/i)
    await expect(heading(page)).toHaveText("P1's turn")
    await tapTurn()
    await expect(heading(page)).toHaveText("P2's turn")
    await tapTurn()
    await expect(heading(page)).toHaveText('Round result')
  })
}

test('a double tap on Ready stays out of the tempo', async ({ page }) => {
  await resizeTo(page, { width: 390, height: 664 })
  await openDuel(page)
  await press(button(page, /start match/i), 'tap')

  /** Taps out a turn and returns the tempo of its four taps, by the browser's own clock. */
  const playTurn = async (): Promise<number> => {
    await page.waitForTimeout(LOOK_MS)
    await doubleTap(page, /ready/i)
    await expect(page.getByText('0/4 taps')).toBeVisible()
    const tapPad = button(page, /^tap$/i)
    const times = await tapPad.evaluateHandle((pad) => {
      const stamps: number[] = []
      pad.addEventListener('click', ({ timeStamp }) => stamps.push(timeStamp))
      return stamps
    })
    await press(tapPad, 'tap')
    for (let i = 1; i < TAPS_PER_TURN; i++) {
      await page.waitForTimeout(BEAT_MS)
      await tapPad.tap()
    }
    const [first, , , last] = await times.jsonValue()
    return Math.round((60_000 * (TAPS_PER_TURN - 1)) / (last - first))
  }

  const p1 = await playTurn()
  const p2 = await playTurn()
  await expect(page.getByText(`P1 ${p1} · off`)).toBeVisible()
  await expect(page.getByText(`P2 ${p2} · off`)).toBeVisible()
})

test('the page stays put when the new heading is already in view', async ({ page }) => {
  await resizeTo(page, { width: 390, height: 664 })
  await openDuel(page)
  const scrolledTo = 40
  await page.evaluate((y) => window.scrollTo(0, y), scrolledTo)
  await playMatch(page, async (title) => {
    expect(await page.evaluate(() => window.scrollY), title).toBe(scrolledTo)
  })
})

test('the Duel tab is no taller than the space under the header', async ({ page }) => {
  const height = 664
  await resizeTo(page, { width: 390, height })
  await openDuel(page)
  const panel = (await page.getByRole('tabpanel').boundingBox())!
  expect(panel.y + panel.height).toBeLessThanOrEqual(height)
})

for (const { width, fontSize } of [
  { width: 390, fontSize: LARGE_FONT_PX },
  { width: 360, fontSize: LARGE_FONT_PX },
  { width: 320, fontSize: HUGE_FONT_PX },
]) {
  test(
    `nothing is cut off at the side at ${width}px with ${fontSize}px text`,
    { tag: '@devtools' },
    async ({ page }) => {
      await resizeTo(page, { width, height: 664 })
      await setBrowserFontSize(page, fontSize)
      await openDuel(page)
      await playMatch(page, async (title) => {
        const { pageWidth, cutOff } = await page.evaluate(() => {
          // A health bar's fill slides out of sight inside its track, which is checked itself.
          const controls = document.querySelectorAll(
            'header :is(a, button), [role="tabpanel"] :not([role="progressbar"] > *)',
          )
          const outside = [...controls].filter((el) => {
            const card = el.closest('[role="tabpanel"] .rounded-2xl')
            const { left, right } = (card ?? document.documentElement).getBoundingClientRect()
            const box = el.getBoundingClientRect()
            return box.left < left || box.right > right
          })
          return {
            pageWidth: document.documentElement.scrollWidth,
            cutOff: outside.map((el) => el.textContent),
          }
        })
        expect(cutOff, title).toEqual([])
        expect(pageWidth, title).toBeLessThanOrEqual(width)
      })
    },
  )
}
