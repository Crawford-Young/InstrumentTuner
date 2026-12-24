import { MAX_DIP_HZ, centDeviation, type Dip } from '/tmp/wt-det/src/lib/pitch.ts'

const CLEAN_DEPTH = 0.03 // above this, noise and ringing strings decide which dip is deepest
const SAME_DEPTH = 0.002 // two dips this close are equally good periods
const NEAR_DEPTH = 0.05 // how shallow a high note's own dip gets between two samples
const HARMONIC_TOLERANCE = 0.03 // relative
const MULTIPLE_TOLERANCE = 0.02 // in periods, for one period; grows with the root of the multiple

// Telling a note that fell an octave from one whose odd partials fade; see followOctave.
const SAME_NOTE_CENTS = 80
const SETTLED_FRAMES = 20 // a third of a second at 60 frames a second
const CLOSE_DEPTH = 0.2 // a shorter period this close to repeating may soon repeat as well
const HELD_DEPTH = 0.1 // once raised, the shorter period may be this shallow
const HELD_RATIO = 1.4 // and this much shallower than the longer one

/** What followOctave knows about the note that is sounding. */
export interface OctaveState {
  /** The detector's own reading, before it is raised. */
  readonly freq: number | null
  /** What to show is `freq * divisor`; 1 = not raised. */
  readonly divisor: number
  /** Frames for which a shorter period came close to repeating without the reading being raised. */
  readonly closeFrames: number
}

export const NEW_NOTE: OctaveState = { freq: null, divisor: 1, closeFrames: 0 }

/** How many times `lag` goes into the shown period, or null if it isn't a whole number of times. */
function divisorOf(lag: number, shownLag: number): number | null {
  const times = shownLag / lag
  const divisor = Math.round(times)
  return Math.abs(times / divisor - 1) < HARMONIC_TOLERANCE ? divisor : null
}

function shownDepth(shownLag: number, dips: readonly Dip[]): number {
  const depths = dips.filter(({ lag }) => divisorOf(lag, shownLag) === 1).map(({ depth }) => depth)
  return Math.min(...depths) // Infinity when there is none
}

/**
 * The detector's mistake is to read too low: 2, 3 or 4 periods repeat as well as one does. When a
 * shorter period repeats as well as the shown one, this is how many times it goes into it; else 1.
 */
export function raisedDivisor(freq: number, dips: readonly Dip[], sampleRate: number): number {
  const shownLag = sampleRate / freq
  const depth = shownDepth(shownLag, dips)
  if (depth > CLEAN_DEPTH) return 1

  const isAsDeep = (dip: Dip): boolean => dip.depth <= depth + SAME_DEPTH
  for (const [i, dip] of dips.entries()) {
    const divisor = divisorOf(dip.lag, shownLag)
    if (divisor === null || divisor < 2 || sampleRate / dip.lag > MAX_DIP_HZ) continue
    if (isAsDeep(dip)) return divisor
    // A period between two samples looks shallow, but its multiples need not. If the shown period
    // were the true one, the multiples it doesn't share would all be shallow.
    const hasDeepMultiple = dips.slice(i + 1).some((other) => {
      const periods = other.lag / dip.lag
      const multiple = Math.round(periods)
      return (
        isAsDeep(other) &&
        greatestCommonDivisor(multiple, divisor) === 1 &&
        Math.abs(periods - multiple) < MULTIPLE_TOLERANCE * Math.sqrt(multiple)
      )
    })
    if (dip.depth <= NEAR_DEPTH && hasDeepMultiple) return divisor
  }
  return 1
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b)
}

/**
 * The octave to show for this frame's reading, given the frames before it.
 *
 * One buffer can't tell a note that was read an octave too low from a lower note whose odd partials
 * have faded: both repeat as well after half the period. Their pasts differ. The fading note was
 * read well for a while with the half period getting closer, so by then it is settled and stays.
 * And a raised note stays raised until the longer period is clearly the better one, so that a depth
 * hovering around a limit doesn't make the octave flicker.
 */
export function followOctave(
  previous: OctaveState,
  freq: number,
  dips: readonly Dip[],
  sampleRate: number,
): OctaveState {
  const isSameNote =
    previous.freq !== null && Math.abs(centDeviation(freq, previous.freq)) <= SAME_NOTE_CENTS
  const { divisor: held, closeFrames } = isSameNote ? previous : NEW_NOTE
  const shownLag = sampleRate / freq
  const depth = shownDepth(shownLag, dips)
  const asked = raisedDivisor(freq, dips, sampleRate)

  if (held > 1) {
    const limit = Math.min(HELD_DEPTH, HELD_RATIO * depth + SAME_DEPTH)
    const isHeld = dips.some((dip) => divisorOf(dip.lag, shownLag) === held && dip.depth < limit)
    return { freq, divisor: asked === 1 && isHeld ? held : asked, closeFrames }
  }
  if (asked > 1) {
    return { freq, divisor: closeFrames > SETTLED_FRAMES ? 1 : asked, closeFrames }
  }
  const isClose = dips.some(
    (dip) => (divisorOf(dip.lag, shownLag) ?? 1) > 1 && dip.depth < CLOSE_DEPTH,
  )
  if (isClose) return { freq, divisor: 1, closeFrames: closeFrames + 1 }
  // In unclear sound, a missing dip says nothing about the note.
  return { freq, divisor: 1, closeFrames: depth <= HELD_DEPTH ? 0 : closeFrames }
}
