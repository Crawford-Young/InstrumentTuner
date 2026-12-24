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

// A string plucked while others ring. The sum repeats best at a period the notes share, often one
// or two octaves below the new string, and no margin on that sum tells it from a note with a weak
// fundamental. So the sound from before the pluck is taken out, at the level it still has, and
// the rest is judged alone.
// The old sound sets that level where it fails to repeat by at least this share of its power.
// Elsewhere it is close to zero, and dividing by it would say nothing.
const TELLING_DIFFERENCE = 0.1
// Below this share of the power, the rest is the old sound's own wavering, not a new string.
const MIN_NEW_SHARE = 0.3
// A string plucked twice also leaves a rest, with some partials taken out, that can look an octave
// or a twelfth higher. Two things give it away. Its dips miss the whole multiples of the first by
// more than ~2 cents, and moving it by one period changes it by more than this share.
const MULTIPLE_TOLERANCE = 0.001
const MAX_REST_CHANGE = 0.02
// Taking the old sound out is not exact, because its partials fade at different rates. This share
// of what was taken out is allowed on top of the octave margin.
const LEFTOVER = 0.1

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

/** What was heard in one buffer, kept so that it can be taken out of a later one. */
interface Sound {
  /** From differenceFunction, which adds up like power when sounds mix. */
  readonly difference: Float64Array
  readonly power: number
  readonly freq: number
}

/** A caller that follows a note passes the same memory in with every buffer. */
export interface PitchMemory {
  /** The last reading. */
  current: Reading | null
  /** The sound before the latest pluck. */
  before: Sound | null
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

// YIN's difference function, for lags 0..maxLag: how far the samples are from repeating.
function differenceFunction(samples: Float32Array, window: number, maxLag: number): Float64Array {
  const correlation = correlate(samples, window)
  let windowEnergy = 0
  for (let i = 0; i < window; i++) windowEnergy += samples[i] * samples[i]
  const floor = windowEnergy * DIFFERENCE_FLOOR

  const result = new Float64Array(maxLag + 1)
  let laggedEnergy = windowEnergy
  for (let lag = 1; lag <= maxLag; lag++) {
    const entering = samples[window + lag - 1]
    const leaving = samples[lag - 1]
    laggedEnergy += entering * entering - leaving * leaving
    result[lag] = windowEnergy + laggedEnergy - 2 * correlation[lag] + floor
  }
  return result
}

// Each value over the mean of those up to it, so that depths compare across lags and levels.
function normalise(difference: Float64Array): Float64Array {
  let runningSum = 0
  return difference.map((value, lag) => {
    runningSum += value
    return lag === 0 ? 1 : (value * lag) / runningSum
  })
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

function isPeriod(dip: Dip, dips: readonly Dip[], allowance = 0): boolean {
  const deepest = Math.min(...dips.map((other) => other.depth))
  const overallMargin = deepest + OVERALL_MARGIN
  if (dip.depth > deepest + overallMargin) return false
  const octaveBelow = dips.find(
    (other) => Math.abs(other.lag / (2 * dip.lag) - 1) < OCTAVE_TOLERANCE,
  )
  if (!octaveBelow) return true
  const octaveMargin = Math.min(octaveBelow.depth + OCTAVE_BASE_MARGIN, OCTAVE_MAX_MARGIN)
  return dip.depth <= octaveBelow.depth + octaveMargin + allowance
}

// The period of a string plucked while the sound before it rings on, or undefined if that isn't
// what this is. Where the new string repeats, only the old sound is left in the difference. So
// the lowest ratio of the two differences is the share of the old sound still there. If the old
// sound has stopped, that share comes out near zero, and the rest is the whole.
function findAddedPeriod(
  now: Sound,
  before: Sound,
  window: number,
  minLag: number,
  maxLag: number,
): Dip | undefined {
  let share = 1
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (before.difference[lag] < TELLING_DIFFERENCE * before.power * window) continue
    share = Math.min(share, now.difference[lag] / before.difference[lag])
  }
  if (now.power - share * before.power < MIN_NEW_SHARE * now.power) return undefined

  const rest = now.difference.map((value, lag) => value - share * before.difference[lag])
  const dips = findDips(normalise(rest), minLag, maxLag)
  const leftover = (LEFTOVER * share * before.power) / now.power
  if (dips.length < 2 || !isPeriod(dips[0], dips, leftover)) return undefined
  const [shortest] = dips
  const isOneNote = dips.every(({ lag }) => {
    const periods = lag / shortest.lag
    return Math.abs(periods / Math.round(periods) - 1) < MULTIPLE_TOLERANCE
  })
  if (!isOneNote) return undefined

  const period = Math.round(shortest.lag)
  let change = 0
  let total = 0
  for (let lag = 1; lag + period <= maxLag; lag++) {
    change += Math.abs(rest[lag + period] - rest[lag])
    total += rest[lag]
  }
  return change < MAX_REST_CHANGE * total ? shortest : undefined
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
 * twice that lag. With a memory there are two exceptions. A string plucked while others ring is
 * read without them, and the last reading may stand against the octave below while it fades. It
 * never stands against a shorter lag: that locks leaps up onto the wrong octave.
 */
export function detectPitchYIN(
  buffer: Float32Array,
  sampleRate: number,
  memory: PitchMemory = { current: null, before: null },
): number | null {
  const { current: last, before } = memory
  memory.current = null

  const minLag = Math.floor(sampleRate / MAX_PITCH_HZ)
  const maxLag = longestLag(sampleRate)
  // Above 192 kHz the largest browser buffer is shorter than the usual window.
  const window = Math.min(analysisWindow(sampleRate), buffer.length - maxLag)
  if (window < maxLag) return null

  // Analyse the NEWEST samples — index 0 is oldest, buffer.length-1 is newest.
  const samples = buffer.subarray(buffer.length - window - maxLag)
  const power = meanPower(samples, window)
  if (Math.sqrt(power) < RMS_THRESHOLD) {
    memory.before = null
    return null
  }

  const readingAt = ({ lag }: Dip): Reading => ({
    freq: sampleRate / lag,
    power,
    residual: residualPower(samples, window, Math.round(lag)),
    repeats: 0,
  })

  const now: Sound = { difference: differenceFunction(samples, window, maxLag), power, freq: 0 }
  const dips = findDips(normalise(now.difference), minLag, maxLag)
  const shared = dips.find((dip) => isPeriod(dip, dips))
  const added = shared && before && findAddedPeriod(now, before, window, minLag, maxLag)
  const harm = added && before ? sampleRate / added.lag / before.freq : 0
  const isHarm = Math.abs(centDeviation(harm || 1, 2)) < SAME_NOTE_CENTS
  if (added && !isHarm && centDeviation(shared.lag, added.lag) > SAME_NOTE_CENTS) {
    const reading = continueFrom(readingAt(added), last)
    // Hold it from the second buffer on: as the old sound changes, it can no longer be taken out so
    // cleanly. Not from the first, which may be a misread one.
    const repeats = reading.repeats && Math.max(reading.repeats, HOLD_AFTER_REPEATS)
    memory.current = { ...reading, repeats }
    return memory.current.freq
  }

  const period = dips.find((dip) => isHeld(readingAt(dip), last) || dip === shared)
  if (!period) return null
  memory.current = continueFrom(readingAt(period), last)
  // Nothing was added to a sound that is no louder than before. A louder one that has settled is
  // what the next pluck will be added to.
  const isSettled = last && power <= last.power && memory.current.repeats >= HOLD_AFTER_REPEATS
  if (!before || power <= before.power || isSettled) memory.before = { ...now, freq: memory.current.freq }
  return memory.current.freq
}
