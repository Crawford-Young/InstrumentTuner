import { describe, it, expect } from 'vitest'
import {
  findClosestNote,
  centDeviation,
  detectPitchYIN,
  samplesNeeded,
  CONCERT_PITCH,
  ALL_NOTES,
} from '@/lib/pitch'
import { BRASS, HUM, PLUCK, SINE, makeTone, semitonesFrom } from '@/test/signals'

const SAMPLE_RATE = 44100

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

  it('keeps no memory: the same buffer always reads the same', () => {
    const buf = makeSine(440, 8192)
    const first = detectPitchYIN(buf, SAMPLE_RATE)
    const second = detectPitchYIN(buf, SAMPLE_RATE)
    expect(second).toBeCloseTo(first!, 1)
  })

  it('reads a clear A4 right after another A4', () => {
    detectPitchYIN(makeSine(440, 8192), SAMPLE_RATE)
    expect(detectPitchYIN(makeSine(440, 8192), SAMPLE_RATE)).toBeCloseTo(440, 0)
  })

  it('reads a clear A4 as A4 right after an A3, not as its sub-harmonic', () => {
    detectPitchYIN(makeSine(220, 8192), SAMPLE_RATE)
    expect(detectPitchYIN(makeSine(440, 8192), SAMPLE_RATE)).toBeCloseTo(440, 0)
  })

  it('octave correction: prefers lower candidate when it is ≥2× better quality', () => {
    // Simulate brass instrument: mix a dominant 2nd partial (880 Hz) with a weaker
    // fundamental (440 Hz). The 2nd partial creates a tau≈50 candidate; the
    // fundamental tau≈100 has lower CMNDF and should win via octave correction.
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
})

const STEADY_VOICES = [
  // The inharmonic upper partials of a real string pull YIN slightly sharp.
  { name: 'sine', voice: SINE, maxCents: 0.5 },
  { name: 'brass', voice: BRASS, maxCents: 0.5 },
  { name: 'pluck', voice: PLUCK, maxCents: 3.5 },
]
const STEADY_RATES = [
  { sampleRate: 44100, bufferSize: 8192 },
  { sampleRate: 48000, bufferSize: 8192 },
  { sampleRate: 96000, bufferSize: 16384 },
]
const C2_HZ = 65.41
const LOWEST_SEMITONE = 2 // D2 (drop D)
const HIGHEST_SEMITONE = 45 // A5
const DETUNINGS = [-0.45, 0, 0.2]

describe('detectPitchYIN on steady tones', () => {
  for (const { sampleRate, bufferSize } of STEADY_RATES) {
    for (const { name, voice, maxCents } of STEADY_VOICES) {
      it(`reads every ${name} note from D2 to A5 within ${maxCents} cents at ${sampleRate} Hz`, () => {
        const wrong: string[] = []
        for (let st = LOWEST_SEMITONE; st <= HIGHEST_SEMITONE; st++) {
          for (const detune of DETUNINGS) {
            const played = semitonesFrom(C2_HZ, st + detune)
            const read = detectPitchYIN(makeTone(played, bufferSize, sampleRate, voice), sampleRate)
            if (read === null || Math.abs(centDeviation(read, played)) > maxCents) {
              wrong.push(`${played.toFixed(1)} read ${read?.toFixed(1)}`)
            }
          }
        }
        expect(wrong).toEqual([])
      })
    }
  }

  it('still reads a tone when the largest browser buffer is shorter than the usual window', () => {
    const sampleRate = 384000
    const read = detectPitchYIN(makeTone(110, 32768, sampleRate, PLUCK), sampleRate)
    expect(Math.abs(centDeviation(read!, 110))).toBeLessThan(3.5)
  })

  it('gives no reading for white noise', () => {
    let seed = 1
    const noise = new Float32Array(8192).map(() => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647 - 0.5
    })
    expect(detectPitchYIN(noise, SAMPLE_RATE)).toBeNull()
  })

  it.each([50, 60])('reads guitar and ukulele strings over %i Hz mains hum', (mains) => {
    const strings = [82.41, 110, 146.83, 196, 246.94, 261.63, 329.63, 392, 440]
    const hum = makeTone(mains, 8192, SAMPLE_RATE, HUM)
    const humLevel = 0.1 // 20 dB below the note
    const wrong = strings.flatMap((freq) => {
      const note = makeTone(freq, 8192, SAMPLE_RATE, PLUCK)
      const result = detectPitchYIN(
        note.map((v, i) => v + humLevel * hum[i]),
        SAMPLE_RATE,
      )
      const cents = result === null ? Infinity : Math.abs(centDeviation(result, freq))
      return cents < 50 ? [] : [`${freq} read ${result?.toFixed(1)}`]
    })
    expect(wrong).toEqual([])
  })

  it('gives no reading for a note below its range', () => {
    expect(detectPitchYIN(makeTone(55, 8192, SAMPLE_RATE, SINE), SAMPLE_RATE)).toBeNull()
    expect(detectPitchYIN(makeTone(61.74, 8192, SAMPLE_RATE, BRASS), SAMPLE_RATE)).toBeNull()
  })
})

describe('samplesNeeded', () => {
  it('covers the same stretch of time at every sample rate', () => {
    const seconds = samplesNeeded(44100) / 44100
    for (const rate of [48000, 96000, 192000]) {
      expect(samplesNeeded(rate) / rate).toBeCloseTo(seconds, 3)
    }
  })
})
