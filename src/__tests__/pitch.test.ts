import { describe, it, expect, vi } from 'vitest'
import { PLUCK, makeTone, type Voice } from '@/test/signals'
import {
  findClosestNote,
  centDeviation,
  detectPitchYIN,
  CONCERT_PITCH,
  ALL_NOTES,
} from '@/lib/pitch'

const SAMPLE_RATE = 44100

// Pure computation: well under 1 s, but several times that on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

function makeSine(freq: number, samples: number, amplitude = 0.8): Float32Array {
  const buf = new Float32Array(samples)
  for (let i = 0; i < samples; i++) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE)
  }
  return buf
}

describe('findClosestNote', () => {
  it('identifies A4 at concert pitch', () => {
    const { note, closestPitch } = findClosestNote(440)
    expect(note).toBe('A4')
    expect(closestPitch).toBeCloseTo(440, 1)
  })

  it('identifies E2 (guitar low E)', () => {
    const { note } = findClosestNote(82.41)
    expect(note).toBe('E2')
  })

  it('identifies A2 (guitar A string)', () => {
    const { note } = findClosestNote(110.0)
    expect(note).toBe('A2')
  })

  it('identifies G4 (ukulele G string)', () => {
    const { note } = findClosestNote(392.0)
    expect(note).toBe('G4')
  })

  it('handles G#3 (accidental)', () => {
    const { note } = findClosestNote(207.65)
    expect(note).toBe('G#3')
  })

  it('handles C4 (middle C)', () => {
    const { note } = findClosestNote(261.63)
    expect(note).toBe('C4')
  })

  it('returns closestPitch as power of two relation to concert pitch', () => {
    const { closestPitch } = findClosestNote(440)
    expect(closestPitch).toBe(440)
  })

  it('uses positive modulo for note index (no negative array access)', () => {
    // Frequencies below A4 produce negative i values; modulo must stay positive
    const { note } = findClosestNote(55) // A1
    expect(note).toBe('A1')
  })
})

describe('centDeviation', () => {
  it('returns 0 when detected equals target', () => {
    expect(centDeviation(440, 440)).toBe(0)
  })

  it('returns ~100 cents for one semitone sharp', () => {
    // A# / Bb4 = 466.16 Hz, one semitone above A4
    expect(centDeviation(466.16, 440)).toBeCloseTo(100, 0)
  })

  it('returns ~-100 cents for one semitone flat', () => {
    expect(centDeviation(415.3, 440)).toBeCloseTo(-100, 0)
  })

  it('returns ~50 cents for quarter-tone sharp', () => {
    const quarterToneSharp = 440 * Math.pow(2, 50 / 1200)
    expect(centDeviation(quarterToneSharp, 440)).toBeCloseTo(50, 1)
  })

  it('returns negative cents when detected is below target', () => {
    expect(centDeviation(430, 440)).toBeLessThan(0)
  })
})

describe('constants', () => {
  it('CONCERT_PITCH is 440', () => {
    expect(CONCERT_PITCH).toBe(440)
  })

  it('ALL_NOTES has 12 entries', () => {
    expect(ALL_NOTES).toHaveLength(12)
  })

  it('ALL_NOTES starts with A', () => {
    expect(ALL_NOTES[0]).toBe('A')
  })
})

describe('detectPitchYIN', () => {
  it('returns null for silence (all zeros)', () => {
    expect(detectPitchYIN(new Float32Array(8192), SAMPLE_RATE)).toBeNull()
  })

  it('returns null when buffer too short', () => {
    expect(detectPitchYIN(new Float32Array(100).fill(0.5), SAMPLE_RATE)).toBeNull()
  })

  it('detects A4 (440 Hz)', () => {
    const freq = detectPitchYIN(makeSine(440, 8192), SAMPLE_RATE)
    expect(freq).not.toBeNull()
    expect(freq!).toBeCloseTo(440, 0)
  })

  it('detects E2 (82.41 Hz) — guitar low E, fundamental is often weakest harmonic', () => {
    const freq = detectPitchYIN(makeSine(82.41, 8192), SAMPLE_RATE)
    expect(freq).not.toBeNull()
    expect(freq!).toBeCloseTo(82.41, 0)
  })

  it('detects E4 (329.63 Hz) — guitar high E', () => {
    const freq = detectPitchYIN(makeSine(329.63, 8192), SAMPLE_RATE)
    expect(freq).not.toBeNull()
    expect(freq!).toBeCloseTo(329.63, 0)
  })

  it('detects Bb3 (233.08 Hz) — Bb trumpet written C', () => {
    const freq = detectPitchYIN(makeSine(233.08, 8192), SAMPLE_RATE)
    expect(freq).not.toBeNull()
    expect(freq!).toBeCloseTo(233.08, 0)
  })

  it('rejects 60 Hz mains hum (below MIN_PITCH_HZ = 65)', () => {
    expect(detectPitchYIN(makeSine(60, 8192), SAMPLE_RATE)).toBeNull()
  })

  it('returns null for constant non-zero signal (DC) — no periodicity', () => {
    expect(detectPitchYIN(new Float32Array(8192).fill(0.5), SAMPLE_RATE)).toBeNull()
  })

  it('returns null for quiet signal below RMS threshold', () => {
    expect(detectPitchYIN(makeSine(440, 8192, 0.001), SAMPLE_RATE)).toBeNull()
  })

  it('hears the note, not its 2nd partial, when the partial is far louder', () => {
    // The partial repeats twice as often, but only the note's own period fits both.
    const buf = new Float32Array(8192)
    for (let i = 0; i < buf.length; i++) {
      buf[i] =
        0.05 * Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE) + // weak fundamental
        0.8 * Math.sin((2 * Math.PI * 880 * i) / SAMPLE_RATE) // dominant 2nd partial
    }
    const freq = detectPitchYIN(buf, SAMPLE_RATE)
    // Should detect the fundamental (440 Hz), not the 2nd partial (880 Hz)
    expect(freq).not.toBeNull()
    expect(freq!).toBeCloseTo(440, 0)
  })

  const VOICES: readonly (readonly [string, Voice])[] = [
    ['plucked', PLUCK],
    ['pure', { partials: [1] }],
    ['bright', { partials: [1, 0.5, 0.33, 0.25, 0.2, 0.16] }],
    ['thin low end', { partials: [0.1, 1, 0.6, 0.5, 0.3, 0.2] }],
  ]

  // C2 to C5, every semitone.
  const NOTES = Array.from({ length: 37 }, (_, i) => 65.41 * Math.pow(2, i / 12))

  // Hard clipping, as when an instrument is right against the microphone.
  const CLIP_GAIN = 20
  const clip = (sample: number) => Math.max(-1, Math.min(1, sample * CLIP_GAIN))
  // Peaks around 0.006 of full scale, a little above the silence gate.
  const QUIET_GAIN = 0.01
  const LEVELS: readonly (readonly [string, (sample: number) => number])[] = [
    ['normal', (sample) => sample],
    ['quiet', (sample) => sample * QUIET_GAIN],
    ['off-centre', (sample) => sample + 0.1],
  ]

  // Every semitone at the usual level. The other levels take one note in five, which still
  // lands on a different note name each time.
  const STRIDE = 5
  const isSampled = (_: number, index: number) => index % STRIDE === 0

  it.each(VOICES)('reads a %s tone in its octave', (_name, voice) => {
    for (const [level, change] of LEVELS) {
      const misread = (level === 'normal' ? NOTES : NOTES.filter(isSampled)).filter((note) => {
        const heard = detectPitchYIN(
          makeTone(note, 8192, SAMPLE_RATE, voice).map(change),
          SAMPLE_RATE,
        )
        return heard === null || Math.abs(centDeviation(heard, note)) > 10
      })
      expect(misread, level).toEqual([])
    }
  })

  it('reads a string too loud for the microphone in its octave', () => {
    for (const note of [82.41, 110, 146.83, 196, 246.94, 329.63]) {
      const heard = detectPitchYIN(makeTone(note, 8192, SAMPLE_RATE, PLUCK).map(clip), SAMPLE_RATE)
      expect(Math.abs(centDeviation(heard!, note))).toBeLessThan(10)
    }
  })

  // Loud and starting inside the window: the parabola through the dip then bottoms out below zero.
  it('reads a note that starts abruptly over a quiet one', () => {
    const ONSET = 7963
    const wave = (n: number) => Math.sin((2 * Math.PI * 196 * n) / SAMPLE_RATE + 2.4)
    const heard = Float32Array.from(
      { length: 8192 },
      (_, n) => 0.01414 * wave(n) + (n < ONSET ? 0 : 0.849 * wave(n - ONSET)),
    )
    expect(detectPitchYIN(heard, SAMPLE_RATE)).not.toBeNull()
  })

  // 20 dB down. Both strings together repeat only after several periods, which reads far too low.
  it.each([
    ['ukulele C4', 261.63, 'E4', 329.63],
    ['ukulele E4', 329.63, 'A4', 440],
    ['guitar E2', 82.41, 'B3', 246.94],
    ['guitar A2', 110, 'E4', 329.63],
  ])('with %s (%d Hz) still ringing, reads %s', (_from, fromHz, _to, toHz) => {
    const RINGING = 0.1
    const ringing = makeTone(fromHz, 8192, SAMPLE_RATE, PLUCK)
    const heard = makeTone(toHz, 8192, SAMPLE_RATE, PLUCK).map((s, i) => s + RINGING * ringing[i])
    expect(Math.abs(centDeviation(detectPitchYIN(heard, SAMPLE_RATE)!, toHz))).toBeLessThan(10)
  })
})
