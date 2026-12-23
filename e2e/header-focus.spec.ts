import { test, expect, type Page } from '@playwright/test'

import { setBrowserFontSize } from './support/browser-font-size'
import { microphoneHearing } from './support/microphone'
import { resizeTo } from './support/viewport'

const TABS = ['Tuner', 'Note', 'Metronome', 'Duel']
const A2_HZ = 110
const LARGE_FONT_PX = 24
const MAX_STEPS = 30

test.use(microphoneHearing(A2_HZ))

async function openTab(page: Page, tab: string): Promise<void> {
  const trigger = page.getByRole('tab', { name: tab })
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-selected', 'true')
}

/** Tab scrolls a control out from behind the header in the frame after it gets focus. */
async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(() => new Promise(requestAnimationFrame))
}

/** Shift+Tab from the foot of the page up to the header; the controls it covered on the way. */
async function coveredOnTheWayUp(page: Page): Promise<string[]> {
  const covered: string[] = []
  await page.locator('footer a').last().focus()
  for (let step = 0; step < MAX_STEPS; step++) {
    await page.keyboard.press('Shift+Tab')
    await nextFrame(page)
    const { name, top, headerBottom, place } = await page.locator(':focus').evaluate((el) => ({
      name: el.getAttribute('aria-label') ?? el.textContent,
      top: el.getBoundingClientRect().top,
      headerBottom: document.querySelector('header')!.getBoundingClientRect().bottom,
      place: el.closest('header') ? 'header' : el.role,
    }))
    if (place === 'header') return covered
    // The panel around the controls can be taller than the space under the header.
    if (place !== 'tabpanel' && top < headerBottom) covered.push(name)
  }
  throw new Error(`Shift+Tab did not reach the header in ${MAX_STEPS} steps`)
}

for (const { width, height, isMobile } of [
  { width: 320, height: 454, isMobile: true },
  { width: 390, height: 664, isMobile: true },
  { width: 667, height: 331, isMobile: true },
  { width: 1280, height: 800, isMobile: false },
]) {
  test.describe(`at ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, isMobile, hasTouch: isMobile })

    for (const tab of TABS) {
      test(`the header never covers the focused control on the ${tab} tab`, async ({ page }) => {
        await page.goto('/')
        await openTab(page, tab)
        expect(await coveredOnTheWayUp(page)).toEqual([])
      })
    }
  })
}

// Both stop buttons and large text make the tallest header that stays at the top.
test(
  'the tallest header does not cover the focused control either',
  { tag: '@devtools' },
  async ({ page }) => {
    await resizeTo(page, { width: 412, height: 664 })
    await setBrowserFontSize(page, LARGE_FONT_PX)
    await page.goto('/')
    await page.getByRole('button', { name: 'Start microphone' }).click()
    await openTab(page, 'Metronome')
    await page.getByRole('button', { name: 'Start metronome' }).click()
    await expect(page.getByRole('button', { name: /— stop$/ })).toHaveCount(2)
    expect(await coveredOnTheWayUp(page)).toEqual([])
  },
)

test('moving between tabs with the arrow keys leaves the page where it was scrolled', async ({
  page,
}) => {
  const scrolledTo = 40
  await resizeTo(page, { width: 390, height: 664 })
  await page.goto('/')
  await openTab(page, 'Tuner')
  await page.evaluate((y) => window.scrollTo(0, y), scrolledTo)
  for (const tab of TABS.slice(1)) {
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: tab })).toBeFocused()
    await nextFrame(page)
    expect(await page.evaluate(() => window.scrollY), tab).toBe(scrolledTo)
  }
})
