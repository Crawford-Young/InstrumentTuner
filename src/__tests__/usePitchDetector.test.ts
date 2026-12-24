import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { usePitchDetector } from '@/hooks/usePitchDetector'
import { PLUCK, makeTone } from '@/test/signals'

const SAMPLE_RATE = 44100

function makeSine(freq: number, samples: number, amplitude = 0.8): Float32Array {
  const buf = new Float32Array(samples)
  for (let i = 0; i < samples; i++) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE)
  }
  return buf
}

// A tone that is almost all 2nd partial.
const withWeakFundamental = (freq: number): Float32Array => {
  const octaveUp = makeSine(2 * freq, 8192)
  return makeSine(freq, 8192, 0.12).map((x, i) => x + octaveUp[i])
}
// Reads A3 by itself, and A4 right after an A4.
const WEAK_A3 = withWeakFundamental(220)

const FRAME_MS = 1000 / 60
const LONG_ENOUGH = 40 // frames after which a note may be raised

/** Plays one buffer after another, a frame apart. */
function listen(first: Float32Array | null) {
  let ms = 0
  const { result, rerender } = renderHook(({ data, ms }) => usePitchDetector(data, ms), {
    initialProps: { data: first, ms },
  })
  const hear = (data: Float32Array | null, frames = 1): void => {
    for (let i = 0; i < frames; i++) rerender({ data, ms: (ms += FRAME_MS) })
  }
  return { result, hear }
}

describe('usePitchDetector', () => {
  it('returns null values when timeDomainData is null', () => {
    const { result } = renderHook(() => usePitchDetector(null, 0))
    expect(result.current.detectedFreq).toBeNull()
    expect(result.current.closestNote).toBeNull()
    expect(result.current.closestPitch).toBeNull()
    expect(result.current.centsDeviation(440)).toBeNull()
  })

  it('returns null values for silence (all zeros)', () => {
    const silent = new Float32Array(8192)
    const { result } = renderHook(() => usePitchDetector(silent, 0))
    expect(result.current.detectedFreq).toBeNull()
    expect(result.current.closestNote).toBeNull()
  })

  it('returns null for buffer too short to analyse', () => {
    const { result } = renderHook(() => usePitchDetector(new Float32Array(200).fill(0.5), 0))
    expect(result.current.detectedFreq).toBeNull()
  })

  it('detects A4 (440 Hz)', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192), 0))
    expect(result.current.closestNote).toBe('A4')
    expect(result.current.detectedFreq).toBeCloseTo(440, 0)
  })

  it('detects E2 (82.41 Hz) — guitar low E', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(82.41, 8192), 0))
    expect(result.current.closestNote).toBe('E2')
  })

  it('detects E4 (329.63 Hz) — guitar high E', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(329.63, 8192), 0))
    expect(result.current.closestNote).toBe('E4')
  })

  it('detects Bb3 (233.08 Hz) — Bb trumpet written C', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(233.08, 8192), 0))
    expect(result.current.closestNote).toBe('A#3')
  })

  it('centsDeviation returns ~0 when detected matches target', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192), 0))
    expect(result.current.centsDeviation(440)).toBeCloseTo(0, 0)
  })

  it('centsDeviation returns negative when detected is flat', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(430, 8192), 0))
    expect(result.current.centsDeviation(440)).toBeLessThan(0)
  })

  it('centsDeviation returns positive when detected is sharp', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(450, 8192), 0))
    expect(result.current.centsDeviation(440)).toBeGreaterThan(0)
  })

  it('includes closestPitch in result', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192), 0))
    expect(result.current.closestPitch).toBeCloseTo(440, 1)
  })

  it('accumulates history and stays on same note across frames, evicting oldest beyond HISTORY_SIZE', () => {
    const { result, hear } = listen(makeSine(440, 8192))
    // 31 renders — exceeds HISTORY_SIZE=7, exercises the shift() eviction path
    hear(makeSine(440, 8192), 30)
    expect(result.current.closestNote).toBe('A4')
  })

  it('resets history on large pitch jump — responds immediately to new note', () => {
    const { result, hear } = listen(makeSine(82.41, 8192))
    expect(result.current.closestNote).toBe('E2')
    hear(makeSine(440, 8192))
    expect(result.current.closestNote).toBe('A4')
  })

  it('starts again after the microphone stops, without the notes from before', () => {
    const { result, hear } = listen(makeSine(261.63, 8192))
    hear(makeSine(261.63, 8192))
    hear(null)
    hear(makeSine(293.66, 8192))
    expect(result.current.closestNote).toBe('D4')
  })

  it('starts again after the microphone stops, without the octave it had settled on', () => {
    const { result, hear } = listen(withWeakFundamental(110))
    hear(withWeakFundamental(110), 30)
    expect(result.current.closestNote).toBe('A2')
    hear(null)
    hear(makeSine(220, 8192), LONG_ENOUGH)
    expect(result.current.closestNote).toBe('A3')
  })

  it('ignores one misread frame in a steady note', () => {
    const [note, stray] = [220, 293.66].map((freq) => makeTone(freq, 8192, SAMPLE_RATE, PLUCK))
    const { result, hear } = listen(note)
    hear(note)
    hear(stray)
    expect(result.current.closestNote).toBe('A3')
  })

  it.each([
    ['silence', () => 0],
    ['loud sound without a pitch', (_: unknown, i: number) => Math.sin(i * i * 1.7)],
  ])('keeps the last reading through %s', (_, sample) => {
    const { result, hear } = listen(makeSine(440, 8192))
    hear(Float32Array.from({ length: 8192 }, sample), 7)
    expect(result.current.detectedFreq).toBeNull()
    hear(WEAK_A3)
    expect(result.current.closestNote).toBe('A4')
  })

  it('shows a note an octave up from the last, without holding the next one there', () => {
    const { result, hear } = listen(WEAK_A3)
    expect(result.current.closestNote).toBe('A3')
    hear(makeSine(440, 8192), LONG_ENOUGH)
    expect(result.current.closestNote).toBe('A4')
    hear(WEAK_A3)
    expect(result.current.closestNote).toBe('A3')
  })

  it('waits after a silence too, as a note struck again may begin without its first partial', () => {
    const { result, hear } = listen(WEAK_A3)
    hear(makeSine(440, 8192), LONG_ENOUGH)
    expect(result.current.closestNote).toBe('A4')
    hear(new Float32Array(8192), 7)
    expect(result.current.detectedFreq).toBeNull()
    hear(makeSine(440, 8192), 30)
    expect(result.current.closestNote).toBe('A3')
  })

  it('still raises a note when a silence came before it', () => {
    const { result, hear } = listen(WEAK_A3)
    hear(new Float32Array(8192), 14)
    hear(WEAK_A3)
    hear(makeSine(440, 8192), LONG_ENOUGH)
    expect(result.current.closestNote).toBe('A4')
  })

  it('keeps a raised note where it is for the few frames shown after it stops', () => {
    const { result, hear } = listen(WEAK_A3)
    hear(makeSine(440, 8192), LONG_ENOUGH)
    hear(new Float32Array(8192), 3)
    expect(result.current.closestNote).toBe('A4')
  })

  it('learns nothing about a note from the frames after it stops', () => {
    const { result, hear } = listen(WEAK_A3)
    for (let i = 0; i < 4; i++) {
      hear(new Float32Array(8192), 5)
      hear(WEAK_A3)
    }
    hear(makeSine(440, 8192), LONG_ENOUGH)
    expect(result.current.closestNote).toBe('A4')
  })

  it('wants the whole proof again after a frame without a pitch', () => {
    const { result, hear } = listen(WEAK_A3)
    hear(makeSine(440, 8192), 30)
    hear(new Float32Array(8192))
    hear(makeSine(440, 8192), 30)
    expect(result.current.closestNote).toBe('A3')
  })
})
