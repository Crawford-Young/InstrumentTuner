import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { usePitchDetector } from '@/hooks/usePitchDetector'
import { INSTRUMENTS, detectClosestString } from '@/lib/instruments'
import { PLUCK, highPass, makeStream } from '@/test/signals'

const SAMPLE_RATE = 44100
const BUFFER_SIZE = 8192
const PLUCK_SECONDS = 1
const FRAME_SECONDS = 1 / 30
// The filter useAudioAnalyzer puts in front of the detector. It cuts into D2, the lowest string.
const HUM_FILTER_HZ = 80
const HUM_FILTER_Q_DB = -3
const TUNED_CENTS = 5

const STRINGS = INSTRUMENTS.flatMap((instrument) =>
  instrument.strings.map((string) => ({
    title: `${instrument.name} ${string.name}`,
    instrument,
    string,
  })),
)

// Pure computation: well under 1 s, but several times that on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

describe('a plucked string, through the hum filter and the detector', () => {
  it.each(STRINGS)('$title is matched and reads in tune', ({ instrument, string }) => {
    const pluck = [{ freq: string.frequency, seconds: PLUCK_SECONDS }]
    const heard = highPass(
      makeStream(pluck, SAMPLE_RATE, PLUCK, BUFFER_SIZE),
      SAMPLE_RATE,
      HUM_FILTER_HZ,
      HUM_FILTER_Q_DB,
    )
    const { result, rerender } = renderHook(({ data }) => usePitchDetector(data, SAMPLE_RATE), {
      initialProps: { data: heard.slice(0, BUFFER_SIZE) },
    })
    // From the first buffer the note fills to the end of the recording.
    const step = Math.round(FRAME_SECONDS * SAMPLE_RATE)
    for (let start = BUFFER_SIZE; start + BUFFER_SIZE <= heard.length; start += step) {
      rerender({ data: heard.slice(start, start + BUFFER_SIZE) })
      const { detectedFreq, centsDeviation } = result.current
      expect(detectClosestString(detectedFreq!, instrument)).toBe(string)
      expect(Math.abs(centsDeviation(string.frequency)!)).toBeLessThanOrEqual(TUNED_CENTS)
    }
  })
})
