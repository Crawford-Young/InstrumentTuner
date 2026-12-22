import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { usePitchDetector } from '@/hooks/usePitchDetector'
import { centDeviation } from '@/lib/pitch'
import {
  BRASS,
  PLUCK,
  SINE,
  makeStream,
  makeTone,
  semitonesFrom,
  type Segment,
  type Voice,
} from '@/test/signals'

const SAMPLE_RATE = 44100

// The signal sweeps are pure computation: under 1 s each, but several times that on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

function makeSine(freq: number, samples: number, amplitude = 0.8): Float32Array {
  const buf = new Float32Array(samples)
  for (let i = 0; i < samples; i++) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE)
  }
  return buf
}

describe('usePitchDetector', () => {
  it('returns null values when timeDomainData is null', () => {
    const { result } = renderHook(() => usePitchDetector(null, null))
    expect(result.current.detectedFreq).toBeNull()
    expect(result.current.closestNote).toBeNull()
    expect(result.current.closestPitch).toBeNull()
    expect(result.current.centsDeviation(440)).toBeNull()
  })

  it('returns null values for silence (all zeros)', () => {
    const silent = new Float32Array(8192)
    const { result } = renderHook(() => usePitchDetector(silent, SAMPLE_RATE))
    expect(result.current.detectedFreq).toBeNull()
    expect(result.current.closestNote).toBeNull()
  })

  it('returns null for buffer too short to analyse', () => {
    const { result } = renderHook(() =>
      usePitchDetector(new Float32Array(200).fill(0.5), SAMPLE_RATE),
    )
    expect(result.current.detectedFreq).toBeNull()
  })

  it('detects A4 (440 Hz)', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192), SAMPLE_RATE))
    expect(result.current.closestNote).toBe('A4')
    expect(result.current.detectedFreq).toBeCloseTo(440, 0)
  })

  it('detects E2 (82.41 Hz) — guitar low E', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(82.41, 8192), SAMPLE_RATE))
    expect(result.current.closestNote).toBe('E2')
  })

  it('detects E4 (329.63 Hz) — guitar high E', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(329.63, 8192), SAMPLE_RATE))
    expect(result.current.closestNote).toBe('E4')
  })

  it('detects Bb3 (233.08 Hz) — Bb trumpet written C', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(233.08, 8192), SAMPLE_RATE))
    expect(result.current.closestNote).toBe('A#3')
  })

  it('centsDeviation returns ~0 when detected matches target', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192), SAMPLE_RATE))
    expect(result.current.centsDeviation(440)).toBeCloseTo(0, 0)
  })

  it('centsDeviation returns negative when detected is flat', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(430, 8192), SAMPLE_RATE))
    expect(result.current.centsDeviation(440)).toBeLessThan(0)
  })

  it('centsDeviation returns positive when detected is sharp', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(450, 8192), SAMPLE_RATE))
    expect(result.current.centsDeviation(440)).toBeGreaterThan(0)
  })

  it('includes closestPitch in result', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192), SAMPLE_RATE))
    expect(result.current.closestPitch).toBeCloseTo(440, 1)
  })

  it('accumulates history and stays on same note across frames, evicting oldest beyond HISTORY_SIZE', () => {
    const { result, rerender } = renderHook(
      ({ data }: { data: Float32Array }) => usePitchDetector(data, SAMPLE_RATE),
      { initialProps: { data: makeSine(440, 8192) } },
    )
    // 9 renders — exceeds HISTORY_SIZE, exercises the shift() eviction path
    for (let i = 0; i < 8; i++) rerender({ data: makeSine(440, 8192) })
    expect(result.current.closestNote).toBe('A4')
  })

  it('resets history on large pitch jump — responds immediately to new note', () => {
    const { result, rerender } = renderHook(
      ({ data }: { data: Float32Array }) => usePitchDetector(data, SAMPLE_RATE),
      { initialProps: { data: makeSine(82.41, 8192) } },
    )
    expect(result.current.closestNote).toBe('E2')
    rerender({ data: makeSine(440, 8192) })
    expect(result.current.closestNote).toBe('A4')
  })
})

const BUFFER_SIZE = 8192
const FRAME_SECONDS = 1 / 30 // the analyser hands over a buffer every other 60 Hz frame
const NOTE_SECONDS = 0.4
const PAUSE_SECONDS = 0.5
const MAX_READING_ERROR_CENTS = 20

interface Reading {
  readonly time: number
  readonly freq: number | null
}

// Slides the analyser's buffer along a recording, one hook render per step.
function listen(segments: readonly Segment[], voice: Voice): Reading[] {
  const stream = makeStream(segments, SAMPLE_RATE, voice, BUFFER_SIZE)
  const { result, rerender, unmount } = renderHook(
    ({ data }: { data: Float32Array | null }) => usePitchDetector(data, SAMPLE_RATE),
    { initialProps: { data: null as Float32Array | null } },
  )
  const readings: Reading[] = []
  for (let frame = 0; ; frame++) {
    const time = frame * FRAME_SECONDS
    const start = Math.round(time * SAMPLE_RATE)
    if (start + BUFFER_SIZE > stream.length) break
    rerender({ data: stream.slice(start, start + BUFFER_SIZE) })
    readings.push({ time, freq: result.current.detectedFreq })
  }
  unmount()
  return readings
}

function isReading(freq: number | null, target: number): boolean {
  return freq !== null && Math.abs(centDeviation(freq, target)) < MAX_READING_ERROR_CENTS
}

const START_NOTES = [
  { name: 'guitar A2', freq: 110, voice: PLUCK },
  { name: 'guitar G3', freq: 196, voice: PLUCK },
  { name: 'ukulele C4', freq: 261.63, voice: PLUCK },
  { name: 'trumpet C4', freq: 233.08, voice: BRASS },
  { name: 'whistled A4', freq: 440, voice: SINE },
]
const MAX_LEAP = 14
const LEAP_SIZES = Array.from({ length: MAX_LEAP }, (_, i) => i + 1)
const LOWEST_READABLE_HZ = 66

describe('usePitchDetector after a leap', () => {
  for (const { name, freq, voice } of START_NOTES) {
    for (const pause of [0, PAUSE_SECONDS]) {
      it.each([
        ['up', 1],
        ['down', -1],
      ] as const)(
        `reads any leap of up to ${MAX_LEAP} semitones from ${name}, ${pause} s pause: %s`,
        (_, direction) => {
          const wrong: string[] = []
          for (const size of LEAP_SIZES) {
            const leap = direction * size
            const target = semitonesFrom(freq, leap)
            if (target < LOWEST_READABLE_HZ) continue
            const last = listen(
              [
                { freq, seconds: NOTE_SECONDS },
                { freq: null, seconds: pause },
                { freq: target, seconds: NOTE_SECONDS },
              ],
              voice,
            ).at(-1)!.freq
            if (!isReading(last, target)) wrong.push(`${leap} st: ${last?.toFixed(1)}`)
          }
          expect(wrong).toEqual([])
        },
      )
    }
  }

  it('shows nothing during the pause, then the new note', () => {
    const readings = listen(
      [
        { freq: 196, seconds: NOTE_SECONDS },
        { freq: null, seconds: PAUSE_SECONDS },
        { freq: 329.63, seconds: NOTE_SECONDS },
      ],
      PLUCK,
    )
    const pauseEnd = NOTE_SECONDS + PAUSE_SECONDS
    const beforeNewNote = readings.filter((r) => r.time < pauseEnd).at(-1)!
    expect(beforeNewNote.freq).toBeNull()
    expect(isReading(readings.at(-1)!.freq, 329.63)).toBe(true)
  })
})

describe('usePitchDetector with a stray frame', () => {
  it('ignores one misread frame in a steady note', () => {
    const [note, stray] = [220, 293.66].map((freq) => makeTone(freq, 8192, SAMPLE_RATE))
    const { result, rerender } = renderHook(({ data }) => usePitchDetector(data, SAMPLE_RATE), {
      initialProps: { data: note },
    })
    rerender({ data: note.slice() })
    rerender({ data: stray })
    expect(result.current.closestNote).toBe('A3')
  })
})

describe('usePitchDetector response time', () => {
  const STEP_AT = 0.4

  it('clears within 233 ms of an abrupt stop', () => {
    const readings = listen(
      [
        { freq: 110, seconds: STEP_AT },
        { freq: null, seconds: STEP_AT },
      ],
      BRASS,
    )
    const cleared = readings.find((r) => r.time >= STEP_AT && r.freq === null)!
    expect((cleared.time - STEP_AT) * 1000).toBeLessThanOrEqual(233.4)
  })

  it.each([20, 100, 200, 500])('settles within 200 ms of a %i cent change', (cents) => {
    const target = semitonesFrom(110, cents / 100)
    const readings = listen(
      [
        { freq: 110, seconds: STEP_AT },
        { freq: target, seconds: STEP_AT },
      ],
      BRASS,
    )
    const settled = readings.filter((r) => r.time >= STEP_AT + 0.2)
    const errors = settled.map((r) => Math.abs(centDeviation(r.freq!, target)))
    expect(Math.max(...errors)).toBeLessThan(5)
  })
})

describe('usePitchDetector sample rate', () => {
  it.each([
    [48000, 8192],
    [96000, 16384],
  ])('reads A2 as A2 from a %i Hz device', (sampleRate, bufferSize) => {
    const data = makeTone(110, bufferSize, sampleRate, PLUCK)
    const { result } = renderHook(() => usePitchDetector(data, sampleRate))
    expect(result.current.closestNote).toBe('A2')
    expect(Math.abs(result.current.centsDeviation(110)!)).toBeLessThan(3.5)
  })

  it('gives no reading while the sample rate is unknown', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192), null))
    expect(result.current.detectedFreq).toBeNull()
  })
})
