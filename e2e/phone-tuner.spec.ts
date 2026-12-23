import { test, expect, type Page } from '@playwright/test'

import { axeSource } from './support/axe-source.mjs'
import { writeSineWav } from './support/sine-wav'
import { stretchFont } from './support/wide-font'

interface AxeWindow {
  readonly axe: {
    run(context: object, options: object): Promise<{ violations: { readonly id: string }[] }>
  }
}

interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const A2_HZ = 110
const TONE_SECONDS = 2
const SPOKEN_TIMEOUT_MS = 10_000
const MIN_TARGET = 44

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

const micButton = (page: Page) => page.getByRole('button', { name: /^(Start|Stop) microphone$/ })
const boxOf = async (page: Page, name: string): Promise<Box> => {
  const box = await page.getByRole('button', { name }).boundingBox()
  if (!box) throw new Error(`"${name}" is not rendered`)
  return box
}

// Focus and clicks before React takes over the served page go unnoticed; a tab that answers
// shows it has.
const waitUntilInteractive = async (page: Page): Promise<void> => {
  for (const name of ['Metronome', 'Tuner']) {
    const tab = page.getByRole('tab', { name })
    await expect(async () => {
      await tab.click()
      await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 500 })
    }).toPass()
  }
}

// Lets the resize event and whatever it sets off finish.
const nextFrames = (page: Page): Promise<unknown> =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )

// Screen sizes, with the height left once the browser's own bars are showing.
const PHONES = [
  { width: 320, height: 568, visible: 454 },
  { width: 360, height: 640, visible: 526 },
  { width: 375, height: 667, visible: 553 },
  { width: 390, height: 844, visible: 664 },
  { width: 667, height: 375, visible: 331 },
] as const

for (const { width, height, visible } of PHONES) {
  test(`Start and the gauge fit above the fold at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height: visible })
    await page.goto('/')

    await expect(micButton(page)).toHaveCount(1)
    const start = await boxOf(page, 'Start microphone')
    expect(start.height).toBeGreaterThanOrEqual(MIN_TARGET)
    expect(start.y + start.height).toBeLessThanOrEqual(visible)

    const gauge = (await page.getByRole('img', { name: /^Tuner gauge/ }).boundingBox())!
    expect(gauge.y + gauge.height).toBeLessThanOrEqual(visible)
  })
}

test('a denied microphone explains itself above the fold without moving Start', async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'))
  })
  const { width, visible } = PHONES[0]
  await page.setViewportSize({ width, height: visible })
  await page.goto('/')

  for (const [tab, readout] of [
    ['Tuner', page.getByText('—¢')],
    ['Notes', page.getByText('Awaiting signal')],
  ] as const) {
    await page.reload()
    await page.getByRole('tab', { name: tab }).click()
    const before = await boxOf(page, 'Start microphone')
    await expect(readout, tab).toBeVisible()
    await page.getByRole('button', { name: 'Start microphone' }).click()

    const alert = page.getByRole('alert').filter({ hasText: 'Microphone access denied.' })
    await expect(alert).toBeVisible()
    await expect(readout, tab).toBeHidden()
    expect(await boxOf(page, 'Start microphone'), tab).toEqual(before)
    const box = (await alert.boundingBox())!
    expect(box.y + box.height, tab).toBeLessThanOrEqual(visible)
  }
})

for (const { width, height, visible } of PHONES) {
  test(`Start on the other tabs fits above the fold at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height: visible })
    await page.goto('/')
    for (const [tab, name] of [
      ['Notes', 'Start microphone'],
      ['Metronome', 'Start metronome'],
    ]) {
      await page.getByRole('tab', { name: tab }).click()
      const start = await boxOf(page, name)
      expect(start.height, tab).toBeGreaterThanOrEqual(MIN_TARGET)
      expect(start.y + start.height, tab).toBeLessThanOrEqual(visible)
    }
  })
}

// Each layout has a Start button of its own, and only one is on screen at a time.
test('Start keeps keyboard focus when turning the screen changes the layout', async ({ page }) => {
  await page.goto('/')
  for (const [tab, name] of [
    ['Tuner', 'Start microphone'],
    ['Metronome', 'Start metronome'],
  ]) {
    for (const [from, to] of [
      [
        { width: 600, height: 960 },
        { width: 960, height: 600 },
      ],
      [
        { width: 1280, height: 800 },
        { width: 640, height: 400 },
      ],
    ]) {
      await page.setViewportSize(from)
      await page.getByRole('tab', { name: tab }).click()
      const start = page.getByRole('button', { name })
      await start.focus()
      await page.setViewportSize(to)
      await expect(start, `${tab} at ${to.width}px`).toBeFocused()
      await page.setViewportSize(from)
      await expect(start, `${tab} back at ${from.width}px`).toBeFocused()
    }
  }
})

test('Start does not take focus back once focus has left it', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.goto('/')
  await waitUntilInteractive(page)
  const start = page.getByRole('button', { name: 'Start microphone' })
  await start.focus()
  await start.blur()
  await page.setViewportSize({ width: 620, height: 800 })
  await expect(start).toBeInViewport()
  await nextFrames(page)
  await expect(start).not.toBeFocused()
})

test('moving focus between the layouts leaves the page where it was scrolled', async ({ page }) => {
  // A font that arrives late is first used at the next layout change. That changes the page's
  // height and with it how far it can scroll, so this page keeps the system font throughout.
  await page.route('**/*.woff2', (route) => route.abort())
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.goto('/')
  await waitUntilInteractive(page)
  await page.getByRole('button', { name: 'Start microphone' }).click()
  const stop = page.getByRole('button', { name: 'Stop microphone' })
  await expect(stop).toBeFocused()
  const intro = page.getByRole('heading', { name: 'Start with a guide' })
  await intro.scrollIntoViewIfNeeded()
  const scrollY = await page.evaluate(() => window.scrollY)
  // More than the allowance below, so a jump to the top can't pass.
  expect(scrollY).toBeGreaterThan(100)

  await page.setViewportSize({ width: 620, height: 800 })
  await expect(stop).toBeFocused()
  await nextFrames(page)
  // The tool above the intro is 8px shorter in the phone layout, and the browser may take that off
  // the scroll position. A jump to the button is hundreds of px.
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollY)).toBeLessThanOrEqual(8)
  await expect(intro).toBeInViewport()
})

test('large text keeps the metronome controls inside the card', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await page.goto('/')
  await page.addStyleTag({ content: 'html { font-size: 24px }' })
  await page.getByRole('tab', { name: 'Metronome' }).click()
  const start = page.getByRole('button', { name: 'Start metronome' })
  const card = page.getByRole('tabpanel').locator('> div > div')
  const cardBox = (await card.boundingBox())!
  const startBox = (await start.boundingBox())!
  expect(startBox.x + startBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width)
})

// The alert goes away while a retry is under way, and Retry with it.
for (const { layout, width, height } of [
  { layout: 'phone', width: 390, height: 664 },
  { layout: 'desktop', width: 1280, height: 800 },
]) {
  test(`Retry hands keyboard focus to the microphone button (${layout})`, async ({ page }) => {
    // Refuses the first two requests, then lets the fake microphone through.
    await page.addInitScript(() => {
      const devices = navigator.mediaDevices
      const real = devices.getUserMedia.bind(devices)
      let refusals = 2
      devices.getUserMedia = (constraints) =>
        refusals-- > 0
          ? Promise.reject(new DOMException('denied', 'NotAllowedError'))
          : real(constraints)
    })
    await page.setViewportSize({ width, height })
    await page.goto('/')
    const start = page.getByRole('button', { name: 'Start microphone' })
    const retry = page.getByRole('button', { name: 'Retry' })

    await start.click()
    await retry.focus()
    await page.keyboard.press('Enter')
    await expect(start).toBeFocused()

    // Refused again: the alert is back, and focus has not moved.
    await expect(retry).toBeVisible()
    await expect(start).toBeFocused()

    await retry.focus()
    await page.keyboard.press('Space')
    await expect(page.getByRole('button', { name: 'Stop microphone' })).toBeFocused()
  })
}

// A page that changes height while scrolled makes the browser correct the scroll position,
// which jolts the sticky header.
test('the Note Detector keeps its size when a note is heard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  await page.getByRole('tab', { name: 'Notes' }).click()
  await expect(page.getByText('Awaiting signal')).toBeVisible()
  const before = await boxOf(page, 'Start microphone')

  await page.getByRole('button', { name: 'Start microphone' }).click()
  await expect(page.getByText('Awaiting signal')).toBeHidden()
  expect(await boxOf(page, 'Stop microphone')).toEqual(before)
})

const SIDE_MARGIN = 16
const WIDTHS = [320, 360, 375, 390, 430, 568, 640, 667, 740, 768, 820, 1024] as const

interface HeaderLayout {
  readonly height: number
  readonly stops: readonly Box[]
  readonly rightEdge: number
  readonly tabRows: number
}

// One round trip per width: pitch detection keeps the page busy while the microphone runs.
async function headerAt(page: Page, width: number): Promise<HeaderLayout> {
  await page.setViewportSize({ width, height: 800 })
  return page.locator('header').evaluate((header) => {
    const boxOfEl = (el: Element): Box => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return { x, y, width, height }
    }
    const buttons = [...header.querySelectorAll('button:not([role="tab"])')]
    const tabs = [...header.querySelectorAll('[role="tab"]')]
    return {
      height: header.getBoundingClientRect().height,
      stops: buttons.filter((b) => b.ariaLabel?.endsWith('— stop')).map(boxOfEl),
      rightEdge: Math.max(...buttons.map((b) => b.getBoundingClientRect().right)),
      tabRows: new Set(tabs.map((tab) => tab.getBoundingClientRect().top)).size,
    }
  })
}

// Wider than DejaVu Sans, the widest system font measured, which sets this name at 105px.
const WIDE_FONT_PX = 115

for (const { font, isWide } of [
  { font: "the page's own font", isWide: false },
  { font: 'a wide system font', isWide: true },
]) {
  test(`the header fits both stop buttons beside its other links in ${font}`, async ({ page }) => {
    // The tabs animate their widths, so a height measured mid-way would not be the final one.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    if (isWide) await stretchFont(page, WIDE_FONT_PX)
    const idleHeights = new Map<number, number>()
    for (const width of WIDTHS) idleHeights.set(width, (await headerAt(page, width)).height)

    await page.getByRole('tab', { name: 'Metronome' }).click()
    await page.getByRole('button', { name: 'Start metronome' }).click()
    await page.getByRole('tab', { name: 'Tuner' }).click()
    await micButton(page).click()
    const metronomeStop = page.getByRole('button', { name: 'Metronome at 120 BPM — stop' })
    const micStop = page.getByRole('button', { name: 'Live microphone — stop' })
    await expect(metronomeStop).toBeVisible()
    await expect(micStop).toBeVisible()

    for (const width of WIDTHS) {
      const { height, stops, rightEdge, tabRows } = await headerAt(page, width)
      expect(stops, `at ${width}px`).toHaveLength(2)
      for (const stop of stops) {
        expect(stop.width, `target width at ${width}px`).toBeGreaterThanOrEqual(MIN_TARGET)
        expect(stop.height, `target height at ${width}px`).toBeGreaterThanOrEqual(MIN_TARGET)
      }
      expect(tabRows, `rows of tabs at ${width}px`).toBe(1)
      // Running sounds must not wrap the header onto another line or into its side margin.
      expect(height, `header height at ${width}px`).toBe(idleHeights.get(width))
      expect(rightEdge, `right edge at ${width}px`).toBeLessThanOrEqual(width - SIDE_MARGIN)
    }

    await metronomeStop.click()
    await expect(metronomeStop).toHaveCount(0)
    await expect(micStop).toBeVisible()
  })
}

test('a played string is spoken once it settles, on both reading tabs', async ({ page }) => {
  await page.goto('/')
  await micButton(page).click()
  const status = page.getByRole('status')
  await expect(status).toHaveText('A2: Tuned', { timeout: SPOKEN_TIMEOUT_MS })
  await page.getByRole('tab', { name: /^Note/ }).click()
  await expect(status).toHaveText('A2', { timeout: SPOKEN_TIMEOUT_MS })
})

for (const theme of ['light', 'dark'] as const) {
  test(`no axe violations with everything running in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
    await page.setViewportSize({ width: PHONES[0].width, height: PHONES[0].height })
    await page.goto('/')
    await page.getByRole('tab', { name: 'Metronome' }).click()
    await page.getByRole('button', { name: 'Start metronome' }).click()
    await page.getByRole('tab', { name: 'Tuner' }).click()
    await micButton(page).click()
    await expect(page.getByRole('status')).toHaveText('A2: Tuned', { timeout: SPOKEN_TIMEOUT_MS })

    await page.addScriptTag({ content: axeSource() })
    const violations = await page.evaluate(async () => {
      const { axe } = window as unknown as AxeWindow
      const result = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
      })
      return result.violations.map(({ id }) => id)
    })
    expect(violations).toEqual([])
  })
}

test.describe('with a mouse', () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1280, height: 800 } })

  test('string buttons are 44px tall there too', async ({ page }) => {
    await page.goto('/')
    const strings = page.getByRole('group', { name: 'String selector' }).getByRole('button')
    for (const string of await strings.all()) {
      expect((await string.boundingBox())!.height).toBeGreaterThanOrEqual(MIN_TARGET)
    }
  })
})
