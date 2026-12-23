import type { LaunchOptions, Page } from '@playwright/test'

import { writeSineWav } from './sine-wav'

const TONE_SECONDS = 2

/** What `test.use` gets back from `microphoneHearing`. */
interface MicrophoneFixtures {
  readonly launchOptions: (
    args: { readonly browserName: string },
    provide: (options: LaunchOptions) => Promise<void>,
  ) => Promise<void>
  readonly page: (
    args: { readonly page: Page; readonly browserName: string },
    provide: (page: Page) => Promise<void>,
  ) => Promise<void>
}

function launchOptionsFor(browserName: string, frequencyHz: number): LaunchOptions {
  if (browserName === 'chromium') {
    return {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${writeSineWav(frequencyHz, TONE_SECONDS)}`,
        '--autoplay-policy=no-user-gesture-required',
      ],
    }
  }
  if (browserName === 'firefox') {
    return {
      firefoxUserPrefs: {
        'media.navigator.permission.disabled': true,
        'media.navigator.streams.fake': true,
        'media.navigator.audio.fake_frequency': frequencyHz,
      },
    }
  }
  return {}
}

/**
 * A granted microphone that hears one steady tone. Chromium and Firefox have a fake device for
 * it. WebKit has none, so there the page gets a generated stream instead: everything after
 * getUserMedia is real, the permission check is not.
 */
export function microphoneHearing(frequencyHz: number): MicrophoneFixtures {
  return {
    launchOptions: async ({ browserName }, provide) => {
      await provide(launchOptionsFor(browserName, frequencyHz))
    },
    page: async ({ page, browserName }, provide) => {
      if (browserName === 'webkit') {
        await page.addInitScript((hz) => {
          const PageAudioContext = window.AudioContext
          // On the prototype: WebKit can drop navigator.mediaDevices and make a new one, and
          // anything set on the object itself goes with it.
          MediaDevices.prototype.getUserMedia = async () => {
            const context = new PageAudioContext()
            const tone = context.createOscillator()
            const microphone = context.createMediaStreamDestination()
            tone.frequency.value = hz
            tone.connect(microphone)
            tone.start()
            return microphone.stream
          }
        }, frequencyHz)
      }
      await provide(page)
    },
  }
}
