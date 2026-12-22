import { test, expect } from '@playwright/test'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

// The library grows buttons to 44px on touch pointers, which only an emulated touch
// device shows: a narrow desktop viewport keeps a fine pointer.
test('Retry stays inside its sentence in the microphone alert on touch devices', async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'))
  })
  await page.goto('/')
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
  await page.getByRole('button', { name: 'Start microphone' }).click()

  const retry = page.getByRole('alert').getByRole('button', { name: 'Retry' })
  await expect(retry).toBeVisible()
  const { height, lineHeight } = await retry.evaluate((button) => ({
    height: button.getBoundingClientRect().height,
    lineHeight: parseFloat(getComputedStyle(button.parentElement!).lineHeight),
  }))
  expect(height).toBeLessThanOrEqual(lineHeight)
})
