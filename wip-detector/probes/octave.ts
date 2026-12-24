import { MAX_DIP_HZ, centDeviation, type Dip } from './pitch.ts'

const CLEAN_DEPTH = 0.03 // above this, noise and ringing strings decide which dip is deepest
const SAME_DEPTH = 0.002 // two dips this close are equally good periods
const NEAR_DEPTH = 0.05 // how shallow a high note's own dip gets between two samples
const HARMONIC_TOLERANCE = 0.03 // relative
const MULTIPLE_TOLERANCE = 0.02 // in periods, for one period; grows with the root of the multiple

// Telling a note that fell an octave from one whose odd partials fade; see followOctave.
const SAME_NOTE_CENTS = 80
const PROOF_MS = +(process.env.W ?? 600) // longer than the slowest first partial of a reed or an organ takes to come in
const SETTLED_MS = +(process.env.Z ?? 90) // an attack read too low shows it sooner; two frames on a slow screen are enough
const MAX_FRAME_MS = 100 // a longer gap between two readings proves nothing about the time between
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
  /** For how long, in ms, a shorter period has repeated as well in every reading; null = it hasn't. */
  readonly asGoodMs: number | null
  /** For how long, in ms, none did, over the whole note. */
  readonly rightMs: number
  /** The readings that were right for long enough to be trusted from then on. */
  readonly settled: readonly number[]
}

export const NEW_NOTE: OctaveState = {
  freq: null,
  readAt: 0,
  divisor: 1,
  asGoodMs: null,
  rightMs: 0,
  settled: [],
}

/** A frame without a pitch of its own, as when a note has just stopped, is no evidence of anything. */
export function holdNote(state: OctaveState, now: number): OctaveState {
  return { ...state, readAt: now, asGoodMs: null }
}

/** After a silence the note begins again, but what was learnt about it stays. */
export function restartNote(state: OctaveState, now: number): OctaveState {
  return { ...holdNote(state, now), divisor: 1 }
}

function isSameNote(a: number, b: number): boolean {
  return Math.abs(centDeviation(a, b)) <= SAME_NOTE_CENTS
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
 * The detector's mistake is to read too low: several periods repeat as well as one does. When a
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
 * read well for a while first, so by then it is settled and is never raised, not even when a knock
 * or another note comes in between.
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
  const isHeldNote = previous.freq !== null && isSameNote(freq, previous.freq)
  const note = isHeldNote ? previous : { ...NEW_NOTE, readAt: now, settled: previous.settled }
  const shownLag = sampleRate / freq
  const depth = shownDepth(shownLag, dips)
  const asked = raisedDivisor(freq, dips, sampleRate)
  const elapsed = Math.min(now - note.readAt, MAX_FRAME_MS)
  const next = { ...note, freq, readAt: now, asGoodMs: null }

  if (note.divisor > 1) {
    const limit = Math.min(HELD_DEPTH, HELD_RATIO * depth + SAME_DEPTH)
    const isHeld = dips.some(
      (dip) => divisorOf(dip.lag, shownLag) === note.divisor && dip.depth < limit,
    )
    return { ...next, divisor: asked === 1 && isHeld ? note.divisor : asked }
  }
  const isKnown = (pitch: number): boolean => note.settled.some((known) => isSameNote(pitch, known))
  if (isHeldNote && isKnown(previous.freq) && !isKnown(freq)) {
    // Tuned or bent away from where it settled, it is still the same note.
    return { ...next, settled: [...note.settled, freq] }
  }
  const isSettled = isKnown(freq)
  if (asked > 1) {
    const asGoodMs = note.asGoodMs === null ? 0 : note.asGoodMs + elapsed
    return { ...next, asGoodMs, divisor: asGoodMs >= PROOF_MS && !isSettled ? asked : 1 }
  }
  const rightMs = note.rightMs + elapsed
  const settled = rightMs > SETTLED_MS && !isSettled ? [...note.settled, freq] : note.settled
  return { ...next, rightMs, settled }
}
