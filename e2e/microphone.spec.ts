import { test, expect } from '@playwright/test'

import { writeSineWav } from './support/sine-wav'

// Drives the real getUserMedia → AudioContext → pitch-detection path with a fake
// microphone playing a steady A2 (110 Hz, the guitar's 5th string). Guards the
// Permissions-Policy grant behaviourally, not just as a header string.
const A2_HZ = 110
const TONE_SECONDS = 2
const DETECTION_TIMEOUT_MS = 10_000

test.use({
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${writeSineWav(A2_HZ, TONE_SECONDS)}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
})

test('starting the microphone detects a played A2', async ({ page, context }) => {
  await context.grantPermissions(['microphone'])
  await page.goto('/')
  await page.getByRole('button', { name: 'Start microphone' }).click()

  await expect(page.getByText(/^Detected 1(09|10|11)\.\d Hz$/)).toBeVisible({
    timeout: DETECTION_TIMEOUT_MS,
  })
  await expect(page.getByRole('img', { name: /^Tuner gauge: -?\d+ cents$/ })).toBeVisible()
  await expect(page.getByText('Target A2 · 110.0 Hz')).toBeVisible()
})
