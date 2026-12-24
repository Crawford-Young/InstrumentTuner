import { test, expect } from '@playwright/test'

import { resizeTo } from './support/viewport'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

const NARROWEST_PHONE = 320
const WIDEST_PHONE = 430
const WIDTH_STEP = 5

// The library grows buttons to 44px on touch pointers, which only an emulated touch
// device shows: a narrow desktop viewport keeps a fine pointer.
test('Retry stays inside its sentence in the microphone alert on touch devices', async ({
  page,
}) => {
  await page.addInitScript(() => {
    MediaDevices.prototype.getUserMedia = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'))
  })
  await page.goto('/')
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
  await page.getByRole('button', { name: 'Start microphone' }).click()

  const retry = page.getByRole('alert').getByRole('button', { name: 'Retry' })
  await expect(retry).toBeVisible()
  const { height, lineHeight, width, textWidth } = await retry.evaluate((button) => {
    const text = document.createRange()
    text.selectNodeContents(button)
    return {
      height: button.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(button.parentElement!).lineHeight),
      width: button.getBoundingClientRect().width,
      textWidth: text.getBoundingClientRect().width,
    }
  })
  expect(height).toBeLessThanOrEqual(lineHeight)
  // No padding or minimum width around the word, which would leave a gap in the sentence.
  expect(width).toBeCloseTo(textWidth, 0)
})

// Every width a phone has, so the check doesn't hinge on where one font breaks the line.
test('the full stop after Retry never starts a line of its own', async ({ page }) => {
  await page.addInitScript(() => {
    MediaDevices.prototype.getUserMedia = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'))
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Start microphone' }).click()
  const retry = page.getByRole('alert').getByRole('button', { name: 'Retry' })
  await expect(retry).toBeVisible()

  for (let width = NARROWEST_PHONE; width <= WIDEST_PHONE; width += WIDTH_STEP) {
    await resizeTo(page, { width, height: 844 })
    const gap = await retry.evaluate((button) => {
      const stop = document.createRange()
      stop.selectNode(button.nextSibling!)
      return stop.getBoundingClientRect().left - button.getBoundingClientRect().right
    })
    expect(Math.abs(gap), `at ${width}px`).toBeLessThan(1)
  }
})
