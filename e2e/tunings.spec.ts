import { test, expect, type Locator, type Page } from '@playwright/test'

import { axeSource } from './support/axe-source.mjs'
import { microphoneHearing } from './support/microphone'
import { stretchFont } from './support/wide-font'
import { resizeTo } from './support/viewport'

interface AxeWindow {
  readonly axe: {
    run(context: object, options: object): Promise<{ violations: { readonly id: string }[] }>
  }
}

// A string of Half step down, and no string of standard guitar. Firefox takes its fake
// microphone's frequency as an integer, and this note is one to within a hundredth of a hertz.
const F_SHARP_3_HZ = 185
const SPOKEN_TIMEOUT_MS = 10_000
const MIN_TARGET = 44
const PICKER_NAMES = [
  'Guitar',
  'Half step down',
  'Drop D',
  'DADGAD',
  'Open G',
  'Open D',
  'Ukulele',
  'Ukulele low G',
  'Bb Trumpet',
  'Chromatic',
] as const

test.use({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 664 },
  ...microphoneHearing(F_SHARP_3_HZ),
})

const picker = (page: Page): Locator => page.getByRole('combobox', { name: 'Instrument' })

// Scrolling the open list adds or removes the arrow above and below it one render later, which
// moves the options. click() scrolls and presses within milliseconds, so an arrow could move the
// option between press and release, and Radix picks on release. A person presses what they see.
async function waitForListArrows(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const viewport = document.querySelector('[data-radix-select-viewport]')!
    const { scrollTop, scrollHeight, clientHeight } = viewport
    const hasArrow = (end: Element | null | undefined) => end?.ariaHidden === 'true'
    return (
      hasArrow(viewport.parentElement?.firstElementChild) === scrollTop > 0 &&
      hasArrow(viewport.nextElementSibling) === Math.ceil(scrollTop) < scrollHeight - clientHeight
    )
  })
}

async function pick(page: Page, name: string): Promise<void> {
  await picker(page).click()
  const option = page.getByRole('option', { name, exact: true })
  // Scrolls to the option, so that the click does not have to.
  await option.hover()
  await waitForListArrows(page)
  await option.click()
  await expect(picker(page)).toHaveText(name)
}

test('an alternate tuning is matched against its own strings', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start microphone' }).click()
  await expect(page.getByText('Target G3 · 196.0 Hz')).toBeVisible()

  await pick(page, 'Half step down')
  await expect(page.getByText('Target F#3 · 185.0 Hz')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('F sharp 3: Tuned', {
    timeout: SPOKEN_TIMEOUT_MS,
  })
})

test('Chromatic names the nearest note without the card changing size', async ({ page }) => {
  await page.goto('/')
  await pick(page, 'Chromatic')
  await expect(page.getByRole('group', { name: 'String selector' })).toHaveCount(0)
  await expect(page.getByText('Target —')).toBeVisible()
  const card = page.getByRole('tabpanel').locator('> div > div')
  const idle = await card.boundingBox()

  await page.getByRole('button', { name: 'Start microphone' }).click()
  await expect(page.getByRole('tabpanel').getByText('F#3', { exact: true })).toBeVisible()
  await expect(page.getByText('Target F#3 · 185.0 Hz')).toBeVisible()
  expect(await card.boundingBox()).toEqual(idle)
  await expect(page.getByRole('status')).toHaveText('F sharp 3: Tuned', {
    timeout: SPOKEN_TIMEOUT_MS,
  })
})

const isClipped = (trigger: Locator): Promise<boolean> =>
  trigger.evaluate((element) =>
    [element, ...element.querySelectorAll('span')].some(
      (el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight,
    ),
  )

// As wide as DejaVu Sans sets the longest name.
const WIDE_FONT_PX = 105

for (const { font, isWide } of [
  { font: "the page's own font", isWide: false },
  { font: 'a wide system font', isWide: true },
]) {
  test(`every picker name shows whole beside Start at 320px in ${font}`, async ({ page }) => {
    // The tabs animate their widths, so a box measured mid-way would not be the final one.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await resizeTo(page, { width: 320, height: 454 })
    await page.goto('/')
    if (isWide) await stretchFont(page, WIDE_FONT_PX)
    const start = page.getByRole('button', { name: 'Start microphone' })
    const startBox = (await start.boundingBox())!
    const pickerBox = (await picker(page).boundingBox())!
    expect(startBox.x).toBeGreaterThanOrEqual(pickerBox.x + pickerBox.width)

    for (const name of PICKER_NAMES) {
      await pick(page, name)
      expect(await isClipped(picker(page)), name).toBe(false)
      expect(await start.boundingBox(), name).toEqual(startBox)
      expect((await picker(page).boundingBox())!.height, name).toBeGreaterThanOrEqual(MIN_TARGET)
    }
  })
}

test('large text moves Start below the picker instead of cutting off a name', async ({ page }) => {
  await resizeTo(page, { width: 390, height: 664 })
  await page.goto('/')
  await page.addStyleTag({ content: 'html { font-size: 24px }' })
  for (const name of PICKER_NAMES) {
    await pick(page, name)
    expect(await isClipped(picker(page)), name).toBe(false)
  }
})

const SWIPE_STEPS = 15
const STEP_PX = 10
// A finger dragged up from the bottom edge of the box, one step a frame.
async function swipeUp(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
): Promise<void> {
  const client = await page.context().newCDPSession(page)
  const x = box.x + box.width / 2
  const fromY = box.y + box.height - STEP_PX
  const at = (step: number) => ({ touchPoints: [{ x, y: fromY - step * STEP_PX }] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(0) })
  for (let step = 1; step <= SWIPE_STEPS; step++) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(step) })
    await page.evaluate(() => new Promise(requestAnimationFrame))
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

for (const [width, height] of [
  [320, 454],
  [667, 331],
]) {
  test(`the open picker stays on screen at ${width}x${height}`, async ({ page }) => {
    await resizeTo(page, { width, height })
    await page.goto('/')
    await picker(page).click()
    const box = (await page.getByRole('listbox').boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(height)
    await expect(page.getByRole('option', { name: 'Guitar', exact: true })).toBeInViewport({
      ratio: 1,
    })
  })

  test(
    `a finger reaches the last option of the open picker at ${width}x${height}`,
    { tag: '@devtools' },
    async ({ page }) => {
      await resizeTo(page, { width, height })
      await page.goto('/')
      await picker(page).click()
      const box = (await page.getByRole('listbox').boundingBox())!
      const chromatic = page.getByRole('option', { name: 'Chromatic' })
      await expect(async () => {
        await swipeUp(page, box)
        await expect(chromatic).toBeInViewport({ ratio: 1, timeout: 500 })
      }).toPass()
      await chromatic.tap()
      await expect(picker(page)).toHaveText('Chromatic')
    },
  )
}

async function violations(page: Page): Promise<readonly string[]> {
  return page.evaluate(async () => {
    const { axe } = window as unknown as AxeWindow
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
    })
    return result.violations.map(({ id }) => id)
  })
}

for (const theme of ['light', 'dark'] as const) {
  test(`no axe violations with Chromatic on in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
    await page.goto('/')
    await page.addScriptTag({ content: axeSource() })
    await pick(page, 'Chromatic')
    expect(await violations(page)).toEqual([])

    await page.getByRole('button', { name: 'Start microphone' }).click()
    await expect(page.getByRole('status')).toHaveText('F sharp 3: Tuned', {
      timeout: SPOKEN_TIMEOUT_MS,
    })
    expect(await violations(page)).toEqual([])
  })
}
