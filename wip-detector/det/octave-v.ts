import { MAX_DIP_HZ, centDeviation, type Dip } from '/tmp/wt-det/src/lib/pitch.ts'

const CLEAN_DEPTH = 0.03 // above this, noise and ringing strings decide which dip is deepest
const SAME_DEPTH = 0.002 // two dips this close are equally good periods
const NEAR_DEPTH = 0.05 // how shallow a high note's own dip gets between two samples
const HARMONIC_TOLERANCE = 0.03 // relative
const MULTIPLE_TOLERANCE = 0.02 // in periods, for one period; grows with the root of the multiple

// Telling a note that fell an octave from one whose odd partials fade; see followOctave.
const SAME_NOTE_CENTS = 80
const PROOF_MS = +(process.env.W ?? 200) // a reed's first partial comes in last, so its attack looks like a higher note
const SETTLED_MS = +(process.env.Z ?? 120)
const CLOSE_DEPTH = 0.2 // a shorter period this close to repeating may soon repeat as well
const HELD_DEPTH = 0.1 // once raised, the shorter period may be this shallow
const HELD_RATIO = 1.4 // and this much shallower than the longer one

/** What followOctave knows about the note that is sounding. */
export interface OctaveState {
  /** The detector's own reading, before it is raised. */
  readonly freq: number | null
  /** When it was read, in ms. */
  readonly readAt: number
  /** What to show is `freq * divisor`; 1 = not raised. */
  readonly divisor: number
  /** Since when a shorter period has repeated as well in every reading, in ms; null = it doesn't. */
  readonly asGoodSince: number | null
  /** For how long, in ms, a shorter period came close to that without getting there. */
  readonly closeMs: number
}

export const NEW_NOTE: OctaveState = {
  freq: null,
  readAt: 0,
  divisor: 1,
  asGoodSince: null,
  closeMs: 0,
}

/** After a silence the note begins again, but what was learnt about it stays. */
export function restartNote(state: OctaveState, now: number): OctaveState {
  return { ...state, readAt: now, divisor: 1, asGoodSince: null }
}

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
 * Nor can the attack of a note tell, even of one struck again, so a note is only raised once the
 * shorter period has repeated as well for longer than an attack lasts.
 * And a raised note stays raised until the longer period is clearly the better one, so that a depth
 * hovering around a limit doesn't make the octave flicker.
 */
export function followOctave(
  previous: OctaveState,
  freq: number,
  dips: readonly Dip[],
  sampleRate: number,
  now: number,
): OctaveState {
  const isSameNote =
    previous.freq !== null && Math.abs(centDeviation(freq, previous.freq)) <= SAME_NOTE_CENTS
  const note = isSameNote ? previous : { ...NEW_NOTE, readAt: now }
  const shownLag = sampleRate / freq
  const depth = shownDepth(shownLag, dips)
  const asked = raisedDivisor(freq, dips, sampleRate)
  const next = { ...note, freq, readAt: now }

  if (note.divisor > 1) {
    const limit = Math.min(HELD_DEPTH, HELD_RATIO * depth + SAME_DEPTH)
    const isHeld = dips.some(
      (dip) => divisorOf(dip.lag, shownLag) === note.divisor && dip.depth < limit,
    )
    return { ...next, divisor: asked === 1 && isHeld ? note.divisor : asked }
  }
  if (asked > 1) {
    const asGoodSince = note.asGoodSince ?? now
    const isRaised = now - asGoodSince >= PROOF_MS && note.closeMs <= SETTLED_MS
    return { ...next, asGoodSince, divisor: isRaised ? asked : 1 }
  }
  const isClose = dips.some(
    (dip) => (divisorOf(dip.lag, shownLag) ?? 1) > 1 && dip.depth < CLOSE_DEPTH,
  )
  if (isClose) return { ...next, asGoodSince: null, closeMs: note.closeMs + now - note.readAt }
  // In unclear sound, a missing dip says nothing about the note.
  return { ...next, asGoodSince: null, closeMs: depth <= HELD_DEPTH ? 0 : note.closeMs }
}
