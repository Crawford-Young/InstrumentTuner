const YIN_THRESHOLD = 0.25
const RMS_THRESHOLD = 0.001
const ANALYSIS_SECONDS = 6000 / 44100 // ~136 ms — ~11 periods of guitar E2
const MIN_PITCH_HZ = 65
const MAX_PITCH_HZ = 2000

// Allowances for comparing a period's dip with the dip at twice the lag. The two are equally
// deep at the true period, give or take noise and hum, so allowing nothing reads octaves low
// at random. Hum can double the shallower one, so the allowance grows with the depth value.
// The base stays small because a note whose fundamental is 24 dB below its 2nd partial has
// only 0.008 between the two. The cap is for a fading note: its noise lifts both dips, and
// without the cap one with a weak fundamental jumps up an octave as it dies away.
const OCTAVE_BASE_MARGIN = 0.003
const OCTAVE_MAX_MARGIN = 0.015

// Base allowance against the deepest dip of all; it grows the same way. Looser, because hum can
// favour a multiple of the period. Without it, a note whose 3rd partial dominates reads a
// twelfth high.
const OVERALL_MARGIN = 0.03

const OCTAVE_TOLERANCE = 0.05 // how far from exactly twice the lag still counts as twice

// A note fading into hum. The hum repeats worse at the note's period than at twice that, so the
// buffer alone comes to favour the octave below. But the hum's share stays the same size, while a
// new note an octave down brings its own. So a period is kept once this many buffers in a row have
// repeated it, for as long as what fails to repeat hasn't grown past this factor.
// The count has to outlast the ~4 buffers that straddle two notes and can misread the new one; a
// jump in level, faster than any string fades, starts it again.
const HOLD_AFTER_REPEATS = 4
const HOLD_MAX_GROWTH = 2
const LEVEL_JUMP = 1.7 // ratio of mean powers between two buffers
const SAME_NOTE_CENTS = 60

// Added to every difference value, relative to signal energy. Keeps the rounding residue
// of a constant signal (DC) from looking like a perfect period.
const DIFFERENCE_FLOOR = 1e-9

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

/** One buffer's reading, with what the next one needs in order to hold on to it. */
interface Reading {
  readonly freq: number
  /** Mean power of the analysed samples. */
  readonly power: number
  /** Power of what fails to repeat a period later; the lowest since the note began. */
  readonly residual: number
  /** How many buffers in a row have repeated this note without a jump in level. */
  readonly repeats: number
}

/** The last reading. A caller that follows a note passes the same one in with every buffer. */
export interface PitchMemory {
  current: Reading | null
}

interface Dip {
  readonly lag: number
  readonly depth: number
}

interface Twiddles {
  readonly cos: Float64Array
  readonly sin: Float64Array
}

function analysisWindow(sampleRate: number): number {
  return Math.round(ANALYSIS_SECONDS * sampleRate)
}

function longestLag(sampleRate: number): number {
  return Math.floor(sampleRate / MIN_PITCH_HZ)
}

/** Buffer length detectPitchYIN needs for its full analysis window. */
export function samplesNeeded(sampleRate: number): number {
  return analysisWindow(sampleRate) + longestLag(sampleRate)
}

const twiddleCache = new Map<number, Twiddles>()

function twiddlesFor(size: number): Twiddles {
  const cached = twiddleCache.get(size)
  if (cached) return cached
  const cos = new Float64Array(size / 2)
  const sin = new Float64Array(size / 2)
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / size)
    sin[i] = -Math.sin((2 * Math.PI * i) / size)
  }
  const twiddles = { cos, sin }
  twiddleCache.set(size, twiddles)
  return twiddles
}

// In-place radix-2 FFT; the length must be a power of two.
function fft(re: Float64Array, im: Float64Array): void {
  const size = re.length
  const { cos, sin } = twiddlesFor(size)

  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }

  for (let half = 1; half < size; half *= 2) {
    const stride = size / (2 * half)
    for (let block = 0; block < size; block += 2 * half) {
      for (let k = 0; k < half; k++) {
        const a = block + k
        const b = a + half
        const wr = cos[k * stride]
        const wi = sin[k * stride]
        const xr = re[b] * wr - im[b] * wi
        const xi = re[b] * wi + im[b] * wr
        re[b] = re[a] - xr
        im[b] = im[a] - xi
        re[a] += xr
        im[a] += xi
      }
    }
  }
}

// result[lag] = sum of samples[i] * samples[i + lag] over the first `window` samples,
// valid for lags up to samples.length - window. The FFT makes this far cheaper than
// summing each lag, and keeps high sample rates affordable (direct cost grows with rate²).
function correlate(samples: Float32Array, window: number): Float64Array {
  const size = 2 ** Math.ceil(Math.log2(samples.length))
  // Two real transforms in one: the window goes in the real part, all samples in the imaginary.
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  re.set(samples.subarray(0, window))
  im.set(samples)
  fft(re, im)

  const crossRe = new Float64Array(size)
  const crossIm = new Float64Array(size)
  for (let k = 0; k < size; k++) {
    const mirror = (size - k) % size
    const windowRe = (re[k] + re[mirror]) / 2
    const windowIm = (im[k] - im[mirror]) / 2
    const allRe = (im[k] + im[mirror]) / 2
    const allIm = (re[mirror] - re[k]) / 2
    // conj(conj(window) * all): conjugated so that a second forward FFT inverts it
    crossRe[k] = (windowRe * allRe + windowIm * allIm) / size
    crossIm[k] = (windowIm * allRe - windowRe * allIm) / size
  }
  fft(crossRe, crossIm)
  return crossRe
}

// YIN's cumulative mean normalised difference function, for lags 0..maxLag.
function normalisedDifference(samples: Float32Array, window: number, maxLag: number): Float64Array {
  const correlation = correlate(samples, window)
  let windowEnergy = 0
  for (let i = 0; i < window; i++) windowEnergy += samples[i] * samples[i]
  const floor = windowEnergy * DIFFERENCE_FLOOR

  const result = new Float64Array(maxLag + 1)
  result[0] = 1
  let laggedEnergy = windowEnergy
  let runningSum = 0
  for (let lag = 1; lag <= maxLag; lag++) {
    const entering = samples[window + lag - 1]
    const leaving = samples[lag - 1]
    laggedEnergy += entering * entering - leaving * leaving
    const difference = windowEnergy + laggedEnergy - 2 * correlation[lag] + floor
    runningSum += difference
    result[lag] = (difference * lag) / runningSum
  }
  return result
}

// The lowest point of each valley below the YIN threshold, refined between samples by a
// parabola. One per valley, because noise puts several minima in the wide valley of a low
// note, and the first of them reads sharp. The refined depth matters as much as the lag: on
// high notes the true period falls between samples while twice the period may land on one,
// and would look deeper.
function findDips(cmndf: Float64Array, minLag: number, maxLag: number): Dip[] {
  const dips: Dip[] = []
  let sameValley = false
  for (let lag = minLag; lag < maxLag; lag++) {
    const before = cmndf[lag - 1]
    const here = cmndf[lag]
    const after = cmndf[lag + 1]
    if (here >= YIN_THRESHOLD) sameValley = false
    if (here >= YIN_THRESHOLD || here >= before || here > after) continue
    const offset = (before - after) / (2 * (before - 2 * here + after))
    const dip = { lag: lag + offset, depth: here - ((before - after) * offset) / 4 }
    if (!sameValley) dips.push(dip)
    else if (dip.depth < dips[dips.length - 1].depth) dips[dips.length - 1] = dip
    sameValley = true
  }
  return dips
}

function isPeriod(dip: Dip, dips: readonly Dip[]): boolean {
  const deepest = Math.min(...dips.map((other) => other.depth))
  const overallMargin = deepest + OVERALL_MARGIN
  if (dip.depth > deepest + overallMargin) return false
  const octaveBelow = dips.find(
    (other) => Math.abs(other.lag / (2 * dip.lag) - 1) < OCTAVE_TOLERANCE,
  )
  if (!octaveBelow) return true
  const octaveMargin = Math.min(octaveBelow.depth + OCTAVE_BASE_MARGIN, OCTAVE_MAX_MARGIN)
  return dip.depth <= octaveBelow.depth + octaveMargin
}

function meanPower(samples: Float32Array, window: number): number {
  let energy = 0
  for (let i = 0; i < window; i++) energy += samples[i] * samples[i]
  return energy / window
}

function residualPower(samples: Float32Array, window: number, lag: number): number {
  let energy = 0
  for (let i = 0; i < window; i++) energy += (samples[i] - samples[i + lag]) ** 2
  return energy / window
}

function repeatsNote(reading: Reading, last: Reading | null): last is Reading {
  if (!last) return false
  const levelRatio = Math.max(reading.power / last.power, last.power / reading.power)
  const cents = Math.abs(centDeviation(reading.freq, last.freq))
  return cents < SAME_NOTE_CENTS && levelRatio < LEVEL_JUMP
}

function isHeld(reading: Reading, last: Reading | null): boolean {
  return (
    repeatsNote(reading, last) &&
    last.repeats >= HOLD_AFTER_REPEATS &&
    reading.residual <= last.residual * HOLD_MAX_GROWTH
  )
}

function continueFrom(reading: Reading, last: Reading | null): Reading {
  if (!repeatsNote(reading, last)) return reading
  const residual = Math.min(reading.residual, last.residual)
  return { ...reading, residual, repeats: last.repeats + 1 }
}

/**
 * Pitch of the newest part of the buffer, or null when there is no clear note.
 *
 * The octave comes from this buffer alone: the shortest lag that repeats about as well as
 * twice that lag. With a memory, the last reading may also stand against the octave below while
 * it fades. It never stands against a shorter lag: that locks leaps up onto the wrong octave.
 */
export function detectPitchYIN(
  buffer: Float32Array,
  sampleRate: number,
  memory: PitchMemory = { current: null },
): number | null {
  const last = memory.current
  memory.current = null

  const minLag = Math.floor(sampleRate / MAX_PITCH_HZ)
  const maxLag = longestLag(sampleRate)
  // Above 192 kHz the largest browser buffer is shorter than the usual window.
  const window = Math.min(analysisWindow(sampleRate), buffer.length - maxLag)
  if (window < maxLag) return null

  // Analyse the NEWEST samples — index 0 is oldest, buffer.length-1 is newest.
  const samples = buffer.subarray(buffer.length - window - maxLag)
  const power = meanPower(samples, window)
  if (Math.sqrt(power) < RMS_THRESHOLD) return null

  const readingAt = ({ lag }: Dip): Reading => ({
    freq: sampleRate / lag,
    power,
    residual: residualPower(samples, window, Math.round(lag)),
    repeats: 0,
  })

  const dips = findDips(normalisedDifference(samples, window, maxLag), minLag, maxLag)
  const period = dips.find((dip) => isHeld(readingAt(dip), last) || isPeriod(dip, dips))
  if (!period) return null
  memory.current = continueFrom(readingAt(period), last)
  return memory.current.freq
}
