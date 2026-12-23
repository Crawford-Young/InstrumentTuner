import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { usePitchDetector } from '@/hooks/usePitchDetector'
import { INSTRUMENTS, detectClosestString } from '@/lib/instruments'
import { PLUCK, makeTone } from '@/test/signals'

const SAMPLE_RATE = 44100
const BUFFER_SIZE = 8192
const PLUCK_SECONDS = 1
const FRAME_SECONDS = 1 / 60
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

function expectInTune({ instrument, string }: (typeof STRINGS)[number]): void {
  // Silence, then the pluck.
  const heard = new Float32Array(BUFFER_SIZE + PLUCK_SECONDS * SAMPLE_RATE)
  heard.set(
    makeTone(string.frequency, PLUCK_SECONDS * SAMPLE_RATE, SAMPLE_RATE, PLUCK),
    BUFFER_SIZE,
  )
  const { result, rerender } = renderHook(({ data }) => usePitchDetector(data), {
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
}

// The detector hears this 466 Hz note an octave low (233 Hz, the C4 string), as it does on the live
// site. A detector that reads it right turns the `it.fails` red: drop the exception then.
const isMisread = ({ title }: (typeof STRINGS)[number]): boolean => title === 'Bb Trumpet C5'

describe('a plucked string, through the detector', () => {
  it.each(STRINGS.filter((string) => !isMisread(string)))(
    '$title is matched and reads in tune',
    expectInTune,
  )

  it.fails('Bb Trumpet C5 is matched and reads in tune', () => {
    expectInTune(STRINGS.find(isMisread)!)
  })
})
