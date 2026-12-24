const YIN_THRESHOLD = 0.25
const RMS_THRESHOLD = 0.001
const ANALYSIS_SAMPLES = 6000 // ~136ms at 44100 Hz — ~11 periods of guitar E2
const MIN_PITCH_HZ = 65
const MAX_PITCH_HZ = 2000

// Raising a reading that fell an octave or more; see raiseOctave.
const MAX_RAISED_HZ = 2200 // just past C7 (2093 Hz)
export const P={c:.1,s:.003,n:.05};


const HARMONIC_TOLERANCE = 0.03 // relative
const MULTIPLE_TOLERANCE = 0.02 // in periods, for one period; grows with the root of the multiple

export const CONCERT_PITCH = 440
export const ALL_NOTES = ['A', 'A#', 'B', 'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#'] as const

export interface NoteResult {
  readonly note: string
  readonly closestPitch: number
}

export function findClosestNote(pitch: number): NoteResult {
  const i = Math.round(Math.log2(pitch / CONCERT_PITCH) * 12)
  const note = ALL_NOTES[((i % 12) + 12) % 12] + String(4 + Math.floor((i + 9) / 12))
  const closestPitch = CONCERT_PITCH * Math.pow(2, i / 12)
  return { note, closestPitch }
}

export function centDeviation(detectedFreq: number, targetFreq: number): number {
  return 1200 * Math.log2(detectedFreq / targetFreq)
}

/** A lag at which the sound nearly repeats itself. 0 = an exact repeat. */
export interface Dip {
  readonly lag: number
  readonly depth: number
}

export interface PitchReading {
  readonly freq: number | null
  /** Shortest lag first. Empty when the buffer is silent or too short. */
  readonly dips: readonly Dip[]
}

const NO_READING: PitchReading = { freq: null, dips: [] }

export function detectPitchYIN(
  buffer: Float32Array,
  sampleRate: number,
  prevFreq: number | null = null,
): number | null {
  return readPitch(buffer, sampleRate, prevFreq).freq
}

/**
 * The detector's mistake is to read too low: 2, 3 or 4 periods repeat as well as one does. So when
 * a shorter period repeats as well as the one shown, this gives the shorter one.
 */
export function raiseOctave(freq: number, dips: readonly Dip[], sampleRate: number): number {
  const shownLag = sampleRate / freq
  const shownDepths = dips
    .filter(({ lag }) => Math.abs(lag / shownLag - 1) < HARMONIC_TOLERANCE)
    .map(({ depth }) => depth)
  const shownDepth = Math.min(...shownDepths)
  if (shownDepth > P.c) return freq // also when there is none: Math.min() is Infinity

  const isAsDeep = ({ depth }: Dip): boolean => depth <= shownDepth + P.s
  const shorter = dips.find((dip, i) => {
    const divisor = Math.round(shownLag / dip.lag)
    if (divisor < 2 || sampleRate / dip.lag > MAX_RAISED_HZ) return false
    if (Math.abs(shownLag / dip.lag / divisor - 1) >= HARMONIC_TOLERANCE) return false
    if (isAsDeep(dip)) return true
    // A period between two samples looks shallow, but its multiples need not. If the shown period
    // were the true one, the multiples it doesn't share would all be shallow.
    return (
      dip.depth <= P.n &&
      dips.slice(i + 1).some((other) => {
        const periods = other.lag / dip.lag
        const multiple = Math.round(periods)
        return (
          isAsDeep(other) &&
          greatestCommonDivisor(multiple, divisor) === 1 &&
          Math.abs(periods - multiple) < MULTIPLE_TOLERANCE * Math.sqrt(multiple)
        )
      })
    )
  })
  return shorter ? sampleRate / shorter.lag : freq
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b)
}

function findDips(cmndf: Float32Array, sampleRate: number): Dip[] {
  const dips: Dip[] = []
  for (let lag = Math.floor(sampleRate / MAX_RAISED_HZ); lag < cmndf.length - 1; lag++) {
    const [before, at, after] = [cmndf[lag - 1], cmndf[lag], cmndf[lag + 1]]
    if (at >= before || at > after) continue
    // The bottom of the parabola through the three points.
    const shift = (before - after) / (2 * (before - 2 * at + after))
    dips.push({ lag: lag + shift, depth: at - ((before - after) * shift) / 4 })
  }
  return dips
}

/** The pitch, and every dip the reading was chosen from. */
export function readPitch(
  buffer: Float32Array,
  sampleRate: number,
  prevFreq: number | null = null,
): PitchReading {
  const minLag = Math.floor(sampleRate / MAX_PITCH_HZ)
  const maxLag = Math.floor(sampleRate / MIN_PITCH_HZ)

  if (buffer.length < ANALYSIS_SAMPLES + maxLag) return NO_READING

  // Analyse the NEWEST samples — index 0 is oldest, buffer.length-1 is newest.
  // Without this offset we'd analyse audio from ~fftSize/sampleRate seconds ago.
  const offset = buffer.length - ANALYSIS_SAMPLES - maxLag

  // Silence gate on the samples we actually analyse
  let rms = 0
  for (let i = 0; i < ANALYSIS_SAMPLES; i++) rms += buffer[offset + i] * buffer[offset + i]
  if (Math.sqrt(rms / ANALYSIS_SAMPLES) < RMS_THRESHOLD) return NO_READING

  // Difference function + CMNDF in one pass.
  // DC signal → runningSum=0 → NaN CMNDF → NaN < threshold = false → exhausts loop → null.
  const recent = buffer.subarray(offset)
  const cmndf = new Float32Array(maxLag + 1)
  cmndf[0] = 1
  let runningSum = 0

  for (let tau = 1; tau <= maxLag; tau++) {
    let diff = 0
    for (let i = 0; i < ANALYSIS_SAMPLES; i++) {
      const delta = recent[i] - recent[i + tau]
      diff += delta * delta
    }
    runningSum += diff
    cmndf[tau] = (diff * tau) / runningSum
  }

  const dips = findDips(cmndf, sampleRate)
  const reading = (lag: number): PitchReading => ({ freq: sampleRate / lag, dips })

  // Collect ALL local minima below threshold.
  // For a periodic signal, integer multiples of the period also dip below threshold,
  // but with higher CMNDF values — so best-quality selection naturally finds the fundamental.
  const candidates: Array<{ refinedTau: number; val: number }> = []
  let t = minLag
  while (t < maxLag) {
    if (cmndf[t] < YIN_THRESHOLD) {
      while (t + 1 < maxLag && cmndf[t + 1] < cmndf[t]) t++
      const y1 = cmndf[t - 1]
      const y2 = cmndf[t]
      const y3 = cmndf[t + 1]
      const denom = 2 * (y1 - 2 * y2 + y3)
      /* v8 ignore next */
      const refined = denom !== 0 ? t + (y1 - y3) / denom : t
      if (refined >= minLag && refined <= maxLag) candidates.push({ refinedTau: refined, val: y2 })
      t++
    } else {
      t++
    }
  }

  if (candidates.length === 0) return { freq: null, dips }

  // Without a previous frequency: start from the smallest-tau candidate (standard YIN),
  // then apply octave correction. Brass/strings have a strong 2nd partial whose
  // tau ≈ T0/2 can dip below threshold — the fundamental (tau ≈ T0) always has
  // better CMNDF quality. If an octave-lower candidate is ≥2× better, prefer it.
  if (prevFreq === null) {
    const first = candidates[0]
    for (const cand of candidates.slice(1)) {
      const ratio = cand.refinedTau / first.refinedTau
      if (ratio > 1.7 && ratio < 2.3 && cand.val < first.val * 0.5) {
        return reading(cand.refinedTau)
      }
    }
    return reading(first.refinedTau)
  }

  const fundamentalFreq = sampleRate / candidates[0].refinedTau
  const jumpCents = Math.abs(1200 * Math.log2(fundamentalFreq / prevFreq))

  // Large jump (> 1.25 octaves) means a new note, not harmonic ambiguity — skip continuity
  // scoring so the detector isn't stuck near the previous pitch.
  if (jumpCents > 1500) return reading(candidates[0].refinedTau)

  // Within a reasonable interval: score by quality + continuity so the smoothing history
  // can hold the detector on a subharmonic when the previous frame established one.
  const best = candidates.reduce((a, b) => {
    const scoreA = scoreCandidateYIN(a.val, sampleRate / a.refinedTau, prevFreq)
    const scoreB = scoreCandidateYIN(b.val, sampleRate / b.refinedTau, prevFreq)
    return scoreB > scoreA ? b : a
  })

  return reading(best.refinedTau)
}

function scoreCandidateYIN(cmndfVal: number, freq: number, prevFreq: number): number {
  const quality = 1 - cmndfVal
  const continuity = Math.exp(-Math.abs(Math.log2(freq / prevFreq)) * 2)
  return quality * 0.6 + continuity * 0.4
}
