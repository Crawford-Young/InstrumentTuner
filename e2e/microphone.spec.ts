import { test, expect, type Page } from '@playwright/test'

import { microphoneHearing } from './support/microphone'

// Drives the real getUserMedia → AudioContext → pitch-detection path with a fake
// microphone playing a steady A2 (110 Hz, the guitar's 5th string). In Chromium it
// also guards the Permissions-Policy grant behaviourally, not just as a header string.
const A2_HZ = 110
const DETECTION_TIMEOUT_MS = 10_000

test.use(microphoneHearing(A2_HZ))

const detectedA2 = (page: Page) => page.getByText(/^Detected 1(09|10|11)\.\d Hz$/)

test('starting the microphone detects a played A2', async ({ page }) => {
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
    playNote?: (hz: number, loudness: number) => void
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

    const { getUserMedia } = MediaDevices.prototype
    MediaDevices.prototype.getUserMedia = async function (constraints) {
      const stream = await getUserMedia.call(this, constraints)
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

/** Hands the page a microphone whose sound the test controls. Hears nothing until played. */
async function controlMicrophone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const PageAudioContext = window.AudioContext
    MediaDevices.prototype.getUserMedia = async () => {
      const context = new PageAudioContext()
      const microphone = context.createMediaStreamDestination()
      const tone = context.createOscillator()
      const volume = context.createGain()
      volume.gain.value = 0
      tone.connect(volume).connect(microphone)
      tone.start()
      window.playNote = (hz, loudness) => {
        tone.frequency.value = hz
        volume.gain.value = loudness
      }
      return microphone.stream
    }
  })
}

const play = (page: Page, hz: number, loudness = 0.5) =>
  page.evaluate(([note, volume]) => window.playNote!(note, volume), [hz, loudness])

test('a higher string is not read an octave low after a lower one', async ({ page }) => {
  await controlMicrophone(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Start microphone' }).click()
  await expect(page.getByRole('button', { name: 'Stop microphone' })).toBeVisible()

  for (const [hz, target] of [
    [110, 'Target A2 · 110.0 Hz'],
    [196, 'Target G3 · 196.0 Hz'],
    [146.83, 'Target D3 · 146.8 Hz'],
    [246.94, 'Target B3 · 246.9 Hz'],
  ] as const) {
    await play(page, hz)
    await expect(page.getByText(target)).toBeVisible({ timeout: DETECTION_TIMEOUT_MS })
  }
})

test('a muted microphone says so until it hears something', async ({ page }) => {
  await controlMicrophone(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Start microphone' }).click()

  const hint = page.getByText(/^No sound from the microphone\./)
  await expect(hint).toBeVisible({ timeout: DETECTION_TIMEOUT_MS })
  await expect(page.getByRole('button', { name: 'Stop microphone' })).toBeVisible()

  await play(page, A2_HZ)
  await expect(detectedA2(page)).toBeVisible({ timeout: DETECTION_TIMEOUT_MS })
  await expect(hint).toBeHidden()
})
