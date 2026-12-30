const YIN_THRESHOLD = 0.25
const RMS_THRESHOLD = 0.001
const ANALYSIS_SAMPLES = 6000 // ~136ms at 44100 Hz — ~11 periods of guitar E2
// A dip this close to the deepest one is as good a match: the rest is noise and sampling error.
// Smaller, and a clean note reads an octave low. Larger, and a note whose fundamental is weak
// (a low string on a phone microphone) reads an octave high.
const EQUAL_DIP_MARGIN = 0.004
const EQUAL_DIP_RATIO = 1.2
const MIN_PITCH_HZ = 65
const MAX_PITCH_HZ = 2000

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

interface Dip {
  readonly lag: number
  readonly depth: number
}

/** The dip's true bottom, which falls between samples: the vertex of a parabola through three. */
function refineDip(lag: number, before: number, at: number, after: number): Dip {
  const shift = (before - after) / (2 * (before - 2 * at + after))
  return { lag: lag + shift, depth: at - ((before - after) * shift) / 4 }
}

/** The pitch of the newest samples in the buffer, or null when they hold no clear one. */
export function detectPitchYIN(buffer: Float32Array, sampleRate: number): number | null {
  const minLag = Math.floor(sampleRate / MAX_PITCH_HZ)
  const maxLag = Math.floor(sampleRate / MIN_PITCH_HZ)

  if (buffer.length < ANALYSIS_SAMPLES + maxLag) return null

  // Analyse the NEWEST samples — index 0 is oldest, buffer.length-1 is newest.
  // Without this offset we'd analyse audio from ~fftSize/sampleRate seconds ago.
  const offset = buffer.length - ANALYSIS_SAMPLES - maxLag

  // Silence gate on the samples we actually analyse
  let rms = 0
  for (let i = 0; i < ANALYSIS_SAMPLES; i++) rms += buffer[offset + i] * buffer[offset + i]
  if (Math.sqrt(rms / ANALYSIS_SAMPLES) < RMS_THRESHOLD) return null

  // Difference function + CMNDF in one pass.
  // DC signal → runningSum=0 → NaN CMNDF → NaN < threshold = false → no dips → null.
  const cmndf = new Float32Array(maxLag + 1)
  cmndf[0] = 1
  let runningSum = 0

  for (let tau = 1; tau <= maxLag; tau++) {
    let diff = 0
    for (let i = 0; i < ANALYSIS_SAMPLES; i++) {
      const delta = buffer[offset + i] - buffer[offset + i + tau]
      diff += delta * delta
    }
    runningSum += diff
    cmndf[tau] = (diff * tau) / runningSum
  }

  const dips: Dip[] = []
  for (let lag = minLag; lag < maxLag; lag++) {
    const [before, at, after] = [cmndf[lag - 1], cmndf[lag], cmndf[lag + 1]]
    if (at < YIN_THRESHOLD && at < before && at <= after) {
      dips.push(refineDip(lag, before, at, after))
    }
  }
  if (dips.length === 0) return null

  // The sound repeats after one period, and just as well after two or three, so of the deepest
  // dips the first is the note. A strong 2nd partial (brass, strings) makes an earlier dip at
  // half the period, but a clearly shallower one.
  const deepest = Math.min(...dips.map((dip) => dip.depth))
  const limit = deepest * EQUAL_DIP_RATIO + EQUAL_DIP_MARGIN
  const period = dips.find((dip) => dip.depth <= limit)!
  return sampleRate / period.lag
}
