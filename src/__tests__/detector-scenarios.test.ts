import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { usePitchDetector } from '@/hooks/usePitchDetector'
import { centDeviation } from '@/lib/pitch'
import { makeTone, type Voice } from '@/test/signals'

const SAMPLE_RATE = 44100
const BUFFER_SIZE = 8192
const NEAR_CENTS = 50
const LOW_STRINGS = [82.41, 110, 146.83]
const GUITAR: Voice = {
  partials: [1, 0.8, 0.5, 0.35, 0.2, 0.1],
  decaySeconds: 1.2,
  inharmonicity: 6e-5,
}

// Pure computation over many frames: slow under coverage and on a busy machine.
vi.setConfig({ testTimeout: 60_000 })

// mulberry32: a small seeded generator, so that a failure can be repeated.
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

interface Sound {
  readonly freq: number
  readonly at: number
  readonly level?: number
  readonly voice?: Voice
}

/** Adds the sounds up; each starts at a random point of its cycle. */
function mix(seconds: number, sounds: readonly Sound[], random: () => number): Float32Array {
  const out = new Float32Array(seconds * SAMPLE_RATE)
  for (const { freq, at, level = 1, voice = GUITAR } of sounds) {
    const start = Math.round(at * SAMPLE_RATE)
    const skip = Math.floor((random() * SAMPLE_RATE) / freq)
    const tone = makeTone(freq, out.length - start + skip, SAMPLE_RATE, voice)
    for (let i = start; i < out.length; i++) out[i] += level * tone[i - start + skip]
  }
  return out
}

/** Share of the frames in [from, to) seconds that show another note. */
function wrongShare(
  heard: Float32Array,
  spans: readonly (readonly [number, number, number])[],
  framesPerSecond = 60,
): number {
  const { result, rerender } = renderHook(({ data, ms }) => usePitchDetector(data, ms), {
    initialProps: { data: null as Float32Array | null, ms: 0 },
  })
  let wrong = 0
  let total = 0
  for (let end = BUFFER_SIZE; end <= heard.length; end += SAMPLE_RATE / framesPerSecond) {
    rerender({ data: heard.slice(end - BUFFER_SIZE, end), ms: (1000 * end) / SAMPLE_RATE })
    const span = spans.find(([from, to]) => end / SAMPLE_RATE >= from && end / SAMPLE_RATE < to)
    if (!span) continue
    total++
    const freq = result.current.detectedFreq
    if (freq === null || Math.abs(centDeviation(freq, span[2])) > NEAR_CENTS) wrong++
  }
  return wrong / total
}

describe('the detector on notes that change', () => {
  it('holds the octave while the 2nd partial grows', () => {
    const partial = (freq: number, amount: (progress: number) => number): Float32Array =>
      makeTone(freq, 2 * SAMPLE_RATE, SAMPLE_RATE, { partials: [1] }).map(
        (x, i) => x * amount(i / (2 * SAMPLE_RATE)),
      )
    const [first, second] = [partial(196, () => 0.3), partial(392, (progress) => 0.1 + progress)]
    expect(
      wrongShare(
        first.map((x, i) => x + second[i]),
        [[0.3, 2, 196]],
      ),
    ).toBe(0)
  })

  // Half the period then repeats almost as well as the whole.
  it.each([
    [60, 0.45],
    [60, 0.1],
    [30, 0.1],
    [15, 0.2],
    [10, 0.1],
  ])('holds the octave at %i frames a second while the odd partials fade in %f s', (fps, fade) => {
    const SECONDS = 2.5
    const samples = SECONDS * SAMPLE_RATE
    const odd = makeTone(196, samples, SAMPLE_RATE, { partials: [1, 0, 0.5], decaySeconds: fade })
    const even = makeTone(196, samples, SAMPLE_RATE, { partials: [0, 1, 0, 0.4] })
    const heard = odd.map((x, i) => x + even[i])
    expect(wrongShare(heard, [[0.3, SECONDS, 196]], fps)).toBe(0)
  })

  // A reed's odd partials come in last. Nothing but that tells one stroke from the next.
  it('holds the octave of a reed struck again without a gap', () => {
    const STROKE = 0.6 * SAMPLE_RATE
    const ODD_LATE = 0.22 * SAMPLE_RATE
    const odd = makeTone(110, 4 * STROKE, SAMPLE_RATE, { partials: [1, 0, 0.7, 0, 0.4] })
    const even = makeTone(110, 4 * STROKE, SAMPLE_RATE, { partials: [0, 1, 0, 0.7, 0, 0.4] })
    const heard = odd.map((x, i) => (i % STROKE < ODD_LATE ? 0 : x) + even[i])
    expect(wrongShare(heard, [[0.5, 2.4, 110]])).toBe(0)
  })

  it('reads a softer second pluck of the same string', () => {
    const random = seeded(1)
    for (const freq of [110, 196, 329.63]) {
      const heard = mix(2, [{ freq, at: 0 }, { freq, at: 1, level: 0.4 }], random) // prettier-ignore
      expect(wrongShare(heard, [[0.3, 2, freq]])).toBe(0)
    }
  })

  // A test per seed, so that each has its own time limit.
  it.each([1, 2])('reads ringing strings played low to high (random phases %i)', (seed) => {
    const GAP_SECONDS = 2
    const sounds = LOW_STRINGS.map((freq, i) => ({ freq, at: i * GAP_SECONDS }))
    const heard = mix(LOW_STRINGS.length * GAP_SECONDS, sounds, seeded(seed))
    const spans = sounds.map(({ freq, at }) => [at + 0.5, at + GAP_SECONDS, freq] as const)
    expect(wrongShare(heard, spans)).toBe(0)
  })

  it('settles on every note of a slow melody, not an octave below', () => {
    const NOTE_SECONDS = 1.2
    const random = seeded(4)
    const BRASS: Voice = { partials: [1, 1.6, 1.5, 1.1, 0.7, 0.4] }
    const notes = [932.33, 587.33, 698.46, 349.23, 466.16, 233.08]
    const pieces = notes.map((freq) => mix(NOTE_SECONDS, [{ freq, at: 0, voice: BRASS }], random))
    const heard = Float32Array.from(pieces.flatMap((piece) => [...piece]))
    const spans = notes.map(
      (freq, i) => [i * NOTE_SECONDS + 0.9, (i + 1) * NOTE_SECONDS, freq] as const,
    )
    expect(wrongShare(heard, spans)).toBe(0)
  })
})
