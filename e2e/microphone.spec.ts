import { test, expect, type Page } from '@playwright/test'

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

const detectedA2 = (page: Page) => page.getByText(/^Detected 1(09|10|11)\.\d Hz$/)

test('starting the microphone detects a played A2', async ({ page, context }) => {
  await context.grantPermissions(['microphone'])
  await page.goto('/')
  await page.getByRole('button', { name: 'Start microphone' }).click()

  await expect(detectedA2(page)).toBeVisible({ timeout: DETECTION_TIMEOUT_MS })
  await expect(page.getByRole('img', { name: /^Tuner gauge: -?\d+ cents$/ })).toBeVisible()
  await expect(page.getByText('Target A2 · 110.0 Hz')).toBeVisible()
})

declare global {
  interface Window {
    /** What the page opened, for a test to interrupt or inspect. */
    openedContext?: AudioContext
    openedTrack?: MediaStreamTrack
    /** While true, no audio context can resume, as during a phone call on iOS. */
    audioTaken: boolean
  }
}

async function watchAudio(page: Page, audioTaken: boolean): Promise<void> {
  await page.addInitScript((taken) => {
    window.audioTaken = taken

    const { resume } = AudioContext.prototype
    AudioContext.prototype.resume = function () {
      return window.audioTaken ? new Promise(() => undefined) : resume.call(this)
    }
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options)
        window.openedContext = this
        if (window.audioTaken) void this.suspend()
      }
    }

    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints)
      window.openedTrack = stream.getTracks()[0]
      return stream
    }
  }, audioTaken)
}

test('an interruption clears the reading, and listening resumes by itself', async ({ page }) => {
  await watchAudio(page, false)
  await page.goto('/')
  await page.getByRole('button', { name: 'Start microphone' }).click()
  await expect(detectedA2(page)).toBeVisible({ timeout: DETECTION_TIMEOUT_MS })

  await page.evaluate(() => {
    window.audioTaken = true
    return window.openedContext!.suspend()
  })
  await expect(page.getByText('Detected —')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Stop microphone' })).toBeVisible()

  await page.evaluate(() => {
    window.audioTaken = false
  })
  await expect(detectedA2(page)).toBeVisible({ timeout: DETECTION_TIMEOUT_MS })
})

test('a microphone whose audio never starts can be turned off', async ({ page }) => {
  await watchAudio(page, true)
  await page.goto('/')
  await page.getByRole('button', { name: 'Start microphone' }).click()
  await expect.poll(() => page.evaluate(() => window.openedTrack?.readyState)).toBe('live')

  await page.getByRole('button', { name: 'Stop microphone' }).click()
  await expect(page.getByRole('button', { name: 'Start microphone' })).toBeVisible()
  expect(await page.evaluate(() => window.openedTrack?.readyState)).toBe('ended')
})
