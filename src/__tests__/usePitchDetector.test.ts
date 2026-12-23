import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { usePitchDetector } from '@/hooks/usePitchDetector'
import { centDeviation } from '@/lib/pitch'
import {
  BRASS,
  PLUCK,
  RMS_LEVEL,
  SINE,
  highPass,
  makeNoise,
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

function listen(segments: readonly Segment[], voice: Voice): Reading[] {
  return listenTo(makeStream(segments, SAMPLE_RATE, voice, BUFFER_SIZE))
}

// Slides the analyser's buffer along a recording, one hook render per step.
function listenTo(stream: Float32Array): Reading[] {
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

// Mains hum whose 2nd harmonic is the strongest, as a full-wave rectifier leaves it.
const RECTIFIER_HUM: Voice = { partials: [0.2, 1, 0.1, 0.4, 0.05, 0.2] }
const HUM_DECIBELS = -38 // against the note's attack
const AUDIBLE_DECIBELS = 6 // how far above the hum the note must be to count
const FADE_SECONDS = (PLUCK.decaySeconds! * Math.LN10 * (-HUM_DECIBELS - AUDIBLE_DECIBELS)) / 20
const SETTLE_SECONDS = 0.25

const FADING_NOTES = [
  { name: 'B3 in 60 Hz hum, 120 Hz strongest', freq: 246.94, mains: 60, hum: RECTIFIER_HUM },
  { name: 'A3 in 60 Hz hum, 120 Hz strongest', freq: 220, mains: 60, hum: RECTIFIER_HUM },
  { name: 'D3 in pure 60 Hz hum', freq: 146.83, mains: 60, hum: SINE },
]

// The analyser's 80 Hz high-pass included: it is part of what the detector hears.
function pluckInHum(segments: readonly Segment[], mains: number, hum: Voice): Float32Array {
  const note = makeStream(segments, SAMPLE_RATE, PLUCK, BUFFER_SIZE)
  const background = makeTone(mains, note.length, SAMPLE_RATE, hum)
  const level = 10 ** (HUM_DECIBELS / 20)
  const heard = note.map((sample, i) => sample + level * background[i])
  return highPass(heard, SAMPLE_RATE, 80, -3)
}

describe('usePitchDetector as a plucked note fades into mains hum', () => {
  function octaveErrors(segments: readonly Segment[], mains: number, hum: Voice): string[] {
    const heard = pluckInHum(segments, mains, hum)
    const { freq, seconds } = segments.at(-1)!
    const from = heard.length / SAMPLE_RATE - BUFFER_SIZE / SAMPLE_RATE - seconds + SETTLE_SECONDS
    return listenTo(heard)
      .filter((r) => r.time >= from && !isReading(r.freq, freq!))
      .map((r) => `${r.time.toFixed(2)} s: ${r.freq?.toFixed(1)}`)
  }

  it.each(FADING_NOTES)('keeps the octave of $name', ({ freq, mains, hum }) => {
    expect(octaveErrors([{ freq, seconds: FADE_SECONDS }], mains, hum)).toEqual([])
  })

  it.each(FADING_NOTES)('follows a leap down an octave to $name', ({ freq, mains, hum }) => {
    const leap = [
      { freq: 2 * freq, seconds: NOTE_SECONDS },
      { freq, seconds: FADE_SECONDS },
    ]
    expect(octaveErrors(leap, mains, hum)).toEqual([])
  })
})

describe('usePitchDetector after a leap down to a weak fundamental', () => {
  // The upper octave still repeats well inside such a note, so a held reading could outlive it.
  const WEAK_FUNDAMENTAL = [0.1, 1, 0.05, 0.3]
  const VOICES = [
    { name: 'sustained', decaySeconds: undefined, seconds: NOTE_SECONDS },
    { name: 'ringing', decaySeconds: 0.8, seconds: NOTE_SECONDS },
    { name: 'fading fast', decaySeconds: 0.3, seconds: 0.7 },
  ]

  describe.each(VOICES)('$name', ({ decaySeconds, seconds }) => {
    const voice: Voice = { partials: WEAK_FUNDAMENTAL, decaySeconds }

    it.each([659.26, 523.25, 392, 329.63])('leaves %f Hz for the octave below', (freq) => {
      for (const pause of [0, PAUSE_SECONDS]) {
        const readings = listen(
          [
            { freq, seconds: NOTE_SECONDS },
            { freq: null, seconds: pause },
            { freq: freq / 2, seconds },
          ],
          voice,
        )
        const settled = readings.filter((r) => r.time >= NOTE_SECONDS + pause + SETTLE_SECONDS)
        expect(settled.filter((r) => !isReading(r.freq, freq / 2))).toEqual([])
      }
    })
  })

  it.each([739.99, 440, 293.66])('leaves %f Hz for a much softer octave below', (freq) => {
    const readings = listen(
      [
        { freq, seconds: NOTE_SECONDS },
        { freq: freq / 2, seconds: NOTE_SECONDS, level: 0.1 },
      ],
      { partials: [0.126, 1, 0.07, 0.4] },
    )
    const settled = readings.filter((r) => r.time >= NOTE_SECONDS + SETTLE_SECONDS)
    expect(settled.filter((r) => !isReading(r.freq, freq / 2))).toEqual([])
  })
})

const LOW_STRING = [0.4, 1, 0.7, 0.45, 0.3, 0.2, 0.12, 0.08]
const HIGH_STRING = [1, 0.6, 0.35, 0.2, 0.1, 0.06]
const STRINGS = {
  E2: { freq: 82.41, partials: LOW_STRING, decaySeconds: 2.5 },
  A2: { freq: 110, partials: LOW_STRING, decaySeconds: 2.2 },
  D3: { freq: 146.83, partials: HIGH_STRING, decaySeconds: 1.8 },
  G3: { freq: 196, partials: HIGH_STRING, decaySeconds: 1.5 },
  B3: { freq: 246.94, partials: HIGH_STRING, decaySeconds: 1.3 },
  E4: { freq: 329.63, partials: HIGH_STRING, decaySeconds: 1.1 },
}
type StringName = keyof typeof STRINGS
const STRING_STIFFNESS = 6e-5
const STRING_DAMPING = 0.3
const ROOM_NOISE = 0.0001

interface Strum {
  readonly strings: readonly StringName[]
  readonly gap: number
}

describe('usePitchDetector while the strings before ring on', () => {
  const STRUMS: readonly Strum[] = [
    { strings: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], gap: 2 },
    { strings: ['E2', 'B3'], gap: 3 },
    { strings: ['E2', 'E4'], gap: 3 },
    { strings: ['B3', 'E4'], gap: 1 },
    { strings: ['A2', 'D3'], gap: 2 },
  ]
  const LATE_SECONDS = [0, 0.0013, 0.0037] // moves the new string's partials against the old ones
  const LISTEN_SECONDS = 1.1 // the last string fades first, and later the old ones pull it further
  const RINGING_SETTLE_SECONDS = 0.35 // the buffer has to fill with the new string first
  const TUNED_CENTS = 5 // the app shows "Tuned" within this

  // The strings share partials, which pulls the reading some cents, but never so far that a flat
  // string shows as tuned.
  function isRight(freq: number | null, name: StringName, cents: number): boolean {
    const { freq: inTune } = STRINGS[name]
    if (!isReading(freq, semitonesFrom(inTune, cents / 100))) return false
    return cents === 0 || centDeviation(freq!, inTune) < -TUNED_CENTS
  }

  function wrongReadings({ strings, gap }: Strum, cents: number, late: number): string[] {
    const pluckedAt = strings.map((_, i) => BUFFER_SIZE / SAMPLE_RATE + i * (gap + late))
    const samples = Math.round((pluckedAt.at(-1)! + LISTEN_SECONDS) * SAMPLE_RATE)
    const heard = makeNoise(samples, ROOM_NOISE, 1 + Math.round(late * SAMPLE_RATE))
    const targets = strings.map((name) => semitonesFrom(STRINGS[name].freq, cents / 100))
    strings.forEach((name, i) => {
      const start = Math.round(pluckedAt[i] * SAMPLE_RATE)
      const voice = { ...STRINGS[name], damping: STRING_DAMPING, inharmonicity: STRING_STIFFNESS }
      makeTone(targets[i], samples - start, SAMPLE_RATE, voice).forEach((sample, at) => {
        heard[start + at] += sample
      })
    })
    const readings = listenTo(highPass(heard, SAMPLE_RATE, 80, -3))
    return strings.flatMap((name, i) => {
      // A reading's time is where its buffer starts, so the buffer ends that much later.
      const from = pluckedAt[i] - BUFFER_SIZE / SAMPLE_RATE + RINGING_SETTLE_SECONDS
      const to = (pluckedAt[i + 1] ?? Infinity) - BUFFER_SIZE / SAMPLE_RATE
      return readings
        .filter((r) => r.time >= from && r.time < to)
        .filter((r) => !isRight(r.freq, name, cents))
        .map((r) => `${name} +${(r.time - from).toFixed(2)} s: ${r.freq?.toFixed(1)}`)
    })
  }

  for (const strum of STRUMS) {
    for (const late of LATE_SECONDS) {
      it.each([0, -15, -20])(
        `reads each of ${strum.strings.join(', ')}, ${strum.gap + late} s apart, %i cents off`,
        (cents) => {
          expect(wrongReadings(strum, cents, late)).toEqual([])
        },
      )
    }
  }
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

describe('usePitchDetector after the microphone stops', () => {
  it('starts again without the notes from before', () => {
    const [before, after] = [261.63, 293.66].map((freq) => makeTone(freq, 8192, SAMPLE_RATE))
    const { result, rerender } = renderHook(({ data }) => usePitchDetector(data, SAMPLE_RATE), {
      initialProps: { data: before as Float32Array | null },
    })
    rerender({ data: before.slice() })
    rerender({ data: null })
    rerender({ data: after })
    expect(result.current.closestNote).toBe('D4')
  })
})

describe('usePitchDetector holding the octave of a fading note', () => {
  const [{ freq, mains, hum }] = FADING_NOTES
  const GAP_BUFFERS = 3 // enough to empty the history, so the last reading stands alone

  /** The last reading of the note when `gap` comes just before it. */
  function readAfter(...gap: (Float32Array | null)[]): number | null {
    const heard = pluckInHum([{ freq, seconds: FADE_SECONDS }], mains, hum)
    const { result, rerender } = renderHook(({ data }) => usePitchDetector(data, SAMPLE_RATE), {
      initialProps: { data: null as Float32Array | null },
    })
    const step = Math.round(FRAME_SECONDS * SAMPLE_RATE)
    for (let end = BUFFER_SIZE; end < heard.length; end += step) {
      rerender({ data: heard.slice(end - BUFFER_SIZE, end) })
    }
    gap.forEach((data) => rerender({ data }))
    rerender({ data: heard.slice(-BUFFER_SIZE) })
    return result.current.detectedFreq
  }

  // By now the note alone reads an octave low, so the reading shows whether it is still held.
  it('holds on while the note goes on', () => {
    expect(isReading(readAfter(), freq)).toBe(true)
  })

  it.each([
    { name: 'the microphone stops', makeGap: () => null },
    { name: 'silence', makeGap: () => new Float32Array(BUFFER_SIZE) },
    { name: 'noise', makeGap: () => makeNoise(BUFFER_SIZE, RMS_LEVEL, 1) },
  ])('lets go after $name', ({ makeGap }) => {
    const gap = Array.from({ length: GAP_BUFFERS }, makeGap)
    expect(isReading(readAfter(...gap), freq / 2)).toBe(true)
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
