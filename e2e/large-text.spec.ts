import { test, expect, type Page } from '@playwright/test'

import { setBrowserFontSize } from './support/browser-font-size'
import { writeSineWav } from './support/sine-wav'

// Phones with the browser's text size at 150% (24px) or 200% (32px).
const DEFAULT_FONT_PX = 16
const LARGE_FONT_PX = 24
const HUGE_FONT_PX = 32
const A2_HZ = 110
const TONE_SECONDS = 2
const SCROLL_PX = 100
const TABS = ['Tuner', 'Notes', 'Metronome', 'Duel'] as const

test.use({
  hasTouch: true,
  isMobile: true,
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${writeSineWav(A2_HZ, TONE_SECONDS)}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
})

async function openApp(page: Page, width: number, height: number, font: number): Promise<void> {
  await page.setViewportSize({ width, height })
  await setBrowserFontSize(page, font)
  await page.goto('/')
}

/** A click from script: on a phone, a header that covered the control would swallow a tap. */
async function press(page: Page, role: 'tab' | 'button', name: string): Promise<void> {
  await page.getByRole(role, { name, exact: true }).dispatchEvent('click')
}

async function openTab(page: Page, tab: (typeof TABS)[number]): Promise<void> {
  const trigger = page.getByRole('tab', { name: tab })
  // Radix tabs select on mousedown.
  await trigger.dispatchEvent('mousedown')
  await expect(trigger).toHaveAttribute('aria-selected', 'true')
}

async function startMicAndMetronome(page: Page): Promise<void> {
  await page.context().grantPermissions(['microphone'])
  await press(page, 'button', 'Start microphone')
  await expect(page.getByRole('button', { name: 'Live microphone — stop' })).toBeVisible()
  await openTab(page, 'Metronome')
  await press(page, 'button', 'Start metronome')
  await expect(page.getByRole('button', { name: /^Metronome at \d+ BPM — stop$/ })).toBeVisible()
}

/** Controls and text that reach past the side of the screen, or out of their card. */
async function expectNothingCutOff(page: Page, width: number): Promise<void> {
  const { pageWidth, cutOff } = await page.evaluate(() => {
    const elements = document.querySelectorAll(
      'header *, [role="tabpanel"]:not([hidden]) *, footer *',
    )
    const outside = [...elements].filter((el) => {
      if (el.closest('svg') !== null && el.tagName !== 'svg') return false
      if (el.getClientRects().length === 0) return false
      const card = el.parentElement?.closest('[role="tabpanel"] .rounded-2xl')
      const { left, right } = (card ?? document.body).getBoundingClientRect()
      const box = el.getBoundingClientRect()
      return box.left < left || box.right > right
    })
    return {
      pageWidth: document.documentElement.scrollWidth,
      cutOff: outside.map(
        (el) => `${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent}`,
      ),
    }
  })
  expect(cutOff).toEqual([])
  expect(pageWidth).toBeLessThanOrEqual(width)
}

for (const { width, height, font, running } of [
  { width: 320, height: 568, font: HUGE_FONT_PX, running: false },
  { width: 390, height: 664, font: HUGE_FONT_PX, running: true },
  { width: 320, height: 568, font: LARGE_FONT_PX, running: false },
]) {
  for (const tab of TABS) {
    const state = running ? 'with mic and metronome running' : 'idle'
    test(`${tab} tab fits ${width}px with ${font}px text, ${state}`, async ({ page }) => {
      await openApp(page, width, height, font)
      if (running) await startMicAndMetronome(page)
      await openTab(page, tab)
      // The reading widens the Tuner and Note Detector, so wait for it.
      if (running) await expect(page.getByText('Awaiting signal')).toBeHidden()
      await expectNothingCutOff(page, width)
    })
  }
}

for (const { width, height, font, sticky } of [
  { width: 320, height: 568, font: HUGE_FONT_PX, sticky: false },
  { width: 390, height: 664, font: HUGE_FONT_PX, sticky: false },
  { width: 320, height: 568, font: LARGE_FONT_PX, sticky: false },
  { width: 667, height: 331, font: HUGE_FONT_PX, sticky: false },
  { width: 640, height: 360, font: LARGE_FONT_PX, sticky: false },
  { width: 320, height: 568, font: DEFAULT_FONT_PX, sticky: true },
  { width: 568, height: 260, font: DEFAULT_FONT_PX, sticky: true },
  { width: 667, height: 331, font: DEFAULT_FONT_PX, sticky: true },
]) {
  const behaviour = sticky ? 'stays at the top' : 'scrolls away with the page'
  test(`the header ${behaviour} at ${width}x${height}, ${font}px text`, async ({ page }) => {
    await openApp(page, width, height, font)
    await page.evaluate((y) => window.scrollTo(0, y), SCROLL_PX)
    const header = (await page.locator('header').boundingBox())!
    expect(header.y).toBe(sticky ? 0 : -SCROLL_PX)
  })
}

test('the header buttons keep to one row at 390px with 24px text and both running', async ({
  page,
}) => {
  await openApp(page, 390, 664, LARGE_FONT_PX)
  await startMicAndMetronome(page)
  const live = (await page.getByRole('button', { name: 'Live microphone — stop' }).boundingBox())!
  const theme = (await page.getByRole('button', { name: 'Toggle color theme' }).boundingBox())!
  expect(theme.y).toBe(live.y)
})
