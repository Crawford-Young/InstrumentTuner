import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { usePitchDetector } from '@/hooks/usePitchDetector'

const SAMPLE_RATE = 44100

function makeSine(freq: number, samples: number, amplitude = 0.8): Float32Array {
  const buf = new Float32Array(samples)
  for (let i = 0; i < samples; i++) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE)
  }
  return buf
}

describe('usePitchDetector', () => {
  it('returns null values when timeDomainData is null', () => {
    const { result } = renderHook(() => usePitchDetector(null))
    expect(result.current.detectedFreq).toBeNull()
    expect(result.current.closestNote).toBeNull()
    expect(result.current.closestPitch).toBeNull()
    expect(result.current.centsDeviation(440)).toBeNull()
  })

  it('returns null values for silence (all zeros)', () => {
    const silent = new Float32Array(8192)
    const { result } = renderHook(() => usePitchDetector(silent))
    expect(result.current.detectedFreq).toBeNull()
    expect(result.current.closestNote).toBeNull()
  })

  it('returns null for buffer too short to analyse', () => {
    const { result } = renderHook(() => usePitchDetector(new Float32Array(200).fill(0.5)))
    expect(result.current.detectedFreq).toBeNull()
  })

  it('detects A4 (440 Hz)', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192)))
    expect(result.current.closestNote).toBe('A4')
    expect(result.current.detectedFreq).toBeCloseTo(440, 0)
  })

  it('detects E2 (82.41 Hz) — guitar low E', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(82.41, 8192)))
    expect(result.current.closestNote).toBe('E2')
  })

  it('detects E4 (329.63 Hz) — guitar high E', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(329.63, 8192)))
    expect(result.current.closestNote).toBe('E4')
  })

  it('detects Bb3 (233.08 Hz) — Bb trumpet written C', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(233.08, 8192)))
    expect(result.current.closestNote).toBe('A#3')
  })

  it('centsDeviation returns ~0 when detected matches target', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192)))
    expect(result.current.centsDeviation(440)).toBeCloseTo(0, 0)
  })

  it('centsDeviation returns negative when detected is flat', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(430, 8192)))
    expect(result.current.centsDeviation(440)).toBeLessThan(0)
  })

  it('centsDeviation returns positive when detected is sharp', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(450, 8192)))
    expect(result.current.centsDeviation(440)).toBeGreaterThan(0)
  })

  it('includes closestPitch in result', () => {
    const { result } = renderHook(() => usePitchDetector(makeSine(440, 8192)))
    expect(result.current.closestPitch).toBeCloseTo(440, 1)
  })

  it('accumulates history and stays on same note across frames, evicting oldest beyond HISTORY_SIZE', () => {
    const { result, rerender } = renderHook(
      ({ data }: { data: Float32Array }) => usePitchDetector(data),
      { initialProps: { data: makeSine(440, 8192) } },
    )
    // 9 renders — exceeds HISTORY_SIZE=7, exercises the shift() eviction path
    for (let i = 0; i < 8; i++) rerender({ data: makeSine(440, 8192) })
    expect(result.current.closestNote).toBe('A4')
  })

  // Each upper note also repeats at a period near the lower one's, which must not hold it there.
  it.each([
    ['A2', 110, 'G3', 196],
    ['D3', 146.83, 'B3', 246.94],
    ['D3', 146.83, 'E4', 329.63],
    ['A3', 220, 'A4', 440],
    ['E4', 329.63, 'E2', 82.41],
  ])('after %s, hears %s', (_from, fromHz, to, toHz) => {
    const { result, rerender } = renderHook(({ data }) => usePitchDetector(data), {
      initialProps: { data: makeSine(fromHz, 8192) },
    })
    for (let i = 0; i < 6; i++) rerender({ data: makeSine(fromHz, 8192) })
    for (let i = 0; i < 4; i++) rerender({ data: makeSine(toHz, 8192) })
    expect(result.current.closestNote).toBe(to)
  })

  it('ignores one stray reading among steady ones', () => {
    const { result, rerender } = renderHook(({ data }) => usePitchDetector(data), {
      initialProps: { data: makeSine(440, 8192) },
    })
    for (let i = 0; i < 3; i++) rerender({ data: makeSine(440, 8192) })
    rerender({ data: makeSine(220, 8192) })
    expect(result.current.closestNote).toBe('A4')
  })

  it('starts again after the microphone stops, without the notes from before', () => {
    const { result, rerender } = renderHook(({ data }) => usePitchDetector(data), {
      initialProps: { data: makeSine(261.63, 8192) as Float32Array | null },
    })
    rerender({ data: makeSine(261.63, 8192) })
    rerender({ data: null })
    rerender({ data: makeSine(293.66, 8192) })
    expect(result.current.closestNote).toBe('D4')
  })
})
