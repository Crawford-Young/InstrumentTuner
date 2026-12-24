import { describe, expect, it } from 'vitest'
import { NEW_NOTE, followOctave, raisedDivisor, restartNote, type OctaveState } from '@/lib/octave'
import type { Dip } from '@/lib/pitch'

const RATE = 44100
const LAG = 200
const SHOWN = RATE / LAG

type LagAndDepth = readonly [lag: number, depth: number]
const toDips = (dips: readonly LagAndDepth[]): Dip[] => dips.map(([lag, depth]) => ({ lag, depth }))

describe('raisedDivisor', () => {
  const raise = (...dips: readonly LagAndDepth[]): number =>
    raisedDivisor(SHOWN, toDips(dips), RATE)

  it.each([2, 3, 4, 5])('takes a dip as deep at 1/%i of the period', (divisor) => {
    expect(raise([LAG / divisor, 0.01], [LAG, 0.01])).toBe(divisor)
  })

  it('takes the shortest of several equal dips', () => {
    expect(raise([50, 0.01], [100, 0.01], [150, 0.01], [LAG, 0.01])).toBe(4)
  })

  it('allows for the noise between equal dips, and no more', () => {
    expect(raise([100, 0.0115], [LAG, 0.01])).toBe(2)
    expect(raise([100, 0.013], [LAG, 0.01])).toBe(1)
  })

  it('keeps a reading whose own dip is too shallow to compare', () => {
    expect(raise([100, 0.025], [LAG, 0.025])).toBe(2)
    expect(raise([100, 0.035], [LAG, 0.035])).toBe(1)
  })

  it('compares with the deepest dip near the shown period', () => {
    expect(raise([100, 0.05], [197, 0.05], [LAG, 0.01])).toBe(1)
  })

  it('keeps a reading that has no dip in this buffer', () => {
    expect(raise([100, 0.01], [150, 0.01])).toBe(1)
    expect(raise()).toBe(1)
  })

  it('takes a dip a little off the exact fraction, and no other', () => {
    expect(raise([102, 0.01], [LAG, 0.01])).toBe(2)
    expect(raise([104, 0.01], [LAG, 0.01])).toBe(1)
  })

  // A high note's period falls between two samples, so its own dip looks shallow.
  it('takes a shallower dip when an odd multiple of it is as deep', () => {
    expect(raise([100, 0.04], [LAG, 0.01], [300, 0.011])).toBe(2)
    expect(raise([100, 0.04], [LAG, 0.01], [303, 0.011])).toBe(2)
  })

  it('does not take one that is far shallower, or whose odd multiple is off or shallow', () => {
    expect(raise([100, 0.06], [LAG, 0.01], [300, 0.011])).toBe(1)
    expect(raise([100, 0.04], [LAG, 0.01], [310, 0.011])).toBe(1)
    expect(raise([100, 0.04], [LAG, 0.01], [300, 0.03])).toBe(1)
  })

  it('does not count a multiple of the shown period', () => {
    expect(raise([100, 0.04], [LAG, 0.01], [400, 0.01])).toBe(1)
  })

  it('reaches just past C7', () => {
    const dips = (freq: number) => [1, 2].map((n) => ({ lag: (n * RATE) / freq, depth: 0.01 }))
    expect(raisedDivisor(2093 / 2, dips(2093), RATE)).toBe(2)
    expect(raisedDivisor(1150, dips(2300), RATE)).toBe(1)
  })
})

describe('followOctave', () => {
  /** One frame: how deep the shown period's dip is, and the one at half of it. */
  interface Frame {
    readonly whole: number
    readonly half: number
    readonly freq?: number
  }
  const ALIKE: Frame = { whole: 0.01, half: 0.01 }
  const APART: Frame = { whole: 0.01, half: 0.15 }
  const UNCLEAR: Frame = { whole: 0.2, half: 0.4 }

  const FRAME_MS = 20
  const PROOF = 31 // frames, so 600 ms from the first to the last
  const SETTLED = 6 // frames, the fewest that take longer than 90 ms from the first to the last

  const follow = (frames: readonly Frame[], from = NEW_NOTE, frameMs = FRAME_MS): OctaveState =>
    frames.reduce((state, { whole, half, freq = SHOWN }) => {
      const lag = RATE / freq
      const dips = toDips([[lag / 2, half], [lag, whole]]) // prettier-ignore
      return followOctave(state, freq, dips, RATE, state.readAt + frameMs)
    }, from)
  const times = (count: number, frame: Frame): Frame[] => Array.from({ length: count }, () => frame)
  const raised = follow(times(PROOF, ALIKE))

  it('raises a note once half its period has been as good for 600 ms', () => {
    expect(follow(times(PROOF - 1, ALIKE)).divisor).toBe(1)
    expect(raised).toMatchObject({ freq: SHOWN, divisor: 2 })
  })

  it('measures that in time, not in frames', () => {
    expect(follow(times(7, ALIKE), NEW_NOTE, 100).divisor).toBe(2)
    expect(follow(times(PROOF, ALIKE), NEW_NOTE, 10).divisor).toBe(1)
  })

  it('counts at most 100 ms between two readings, however long the gap was', () => {
    expect(follow(times(6, ALIKE), NEW_NOTE, 5000).divisor).toBe(1)
    expect(follow(times(7, ALIKE), NEW_NOTE, 5000).divisor).toBe(2)
  })

  it.each([
    ['a frame where it is not', APART],
    ['a frame that is unclear', UNCLEAR],
    ['another note', { ...ALIKE, freq: SHOWN * 1.06 }],
  ])('waits again after %s', (_, frame) => {
    const waiting = follow([...times(PROOF - 1, ALIKE), frame])
    expect(follow(times(PROOF - 1, ALIKE), waiting).divisor).toBe(1)
    expect(follow(times(PROOF, ALIKE), waiting).divisor).toBe(2)
  })

  it.each([
    ['a raised note', raised],
    ['one about to be raised', follow(times(PROOF - 1, ALIKE))],
  ])('waits again when %s is followed by silence', (_, state) => {
    const after = restartNote(state, 5000)
    expect(after.divisor).toBe(1)
    expect(follow(times(PROOF - 1, ALIKE), after).divisor).toBe(1)
    expect(follow(times(PROOF, ALIKE), after).divisor).toBe(2)
  })

  const settled = follow(times(SETTLED, APART))
  const long = times(3 * PROOF, ALIKE)

  it('never raises a note that was read right for longer than 90 ms', () => {
    expect(follow(long, settled).divisor).toBe(1)
    expect(follow(long, follow(times(SETTLED - 1, APART))).divisor).toBe(2)
    expect(follow(long, follow(times(1, APART), NEW_NOTE, 100)).divisor).toBe(2)
    expect(follow(long, follow(times(2, APART), NEW_NOTE, 100)).divisor).toBe(1)
  })

  it('adds that time up over the whole note', () => {
    const attack = [...times(4, APART), ALIKE]
    expect(follow([...attack, ...times(2, UNCLEAR), ...long]).divisor).toBe(1)
    expect(follow([...attack, UNCLEAR, ...long]).divisor).toBe(2)
  })

  it('remembers it through a silence, whose length does not count', () => {
    expect(follow(long, restartNote(settled, 5000)).divisor).toBe(1)
    const unsettled = restartNote(follow(times(4, APART)), 5000)
    expect(follow([APART, ...long], unsettled).divisor).toBe(2)
  })

  // A knock on the instrument is read as a note of its own for as long as it rings.
  it('remembers it through another note, long or short', () => {
    const knock = { ...APART, freq: SHOWN * 1.3 }
    expect(follow([knock, ...long], settled).divisor).toBe(1)
    expect(follow([...times(SETTLED, knock), ...long], settled).divisor).toBe(1)
  })

  it('remembers the pitch that was right, not the one it drifted to', () => {
    const drift = [1.04, 1.08, 1.12].map((ratio) => ({ ...UNCLEAR, freq: SHOWN * ratio }))
    expect(follow([...drift, ...long], settled).divisor).toBe(1)
    const last = { ...ALIKE, freq: SHOWN * 1.12 }
    expect(follow([...drift, ...times(3 * PROOF, last)], settled).divisor).toBe(1)
  })

  it('keeps it to that note, however it is bent', () => {
    const played = (ratio: number): Frame[] => times(PROOF, { ...ALIKE, freq: SHOWN * ratio })
    expect(follow(played(1.06), settled).divisor).toBe(2)
    expect(follow(played(1.03), settled).divisor).toBe(1)
    expect(follow([{ ...APART, freq: SHOWN * 1.06 }], raised).divisor).toBe(1)
  })

  it('follows a settled note that is bent once its odd partials have faded', () => {
    const bend = [1.03, 1.06, 1.09].map((ratio) => ({ ...ALIKE, freq: SHOWN * ratio }))
    const bent = follow([...bend, ...times(2 * PROOF, bend[2])], settled)
    expect(bent.divisor).toBe(1)
    expect(bent.settled).toHaveLength(2)
  })

  it('remembers each note once', () => {
    expect(follow(times(5 * SETTLED, APART)).settled).toEqual([SHOWN])
    expect(follow(times(SETTLED, { ...APART, freq: 2 * SHOWN }), settled).settled).toHaveLength(2)
  })

  it('stays raised until the whole period is clearly better', () => {
    expect(follow([{ whole: 0.05, half: 0.07 }], raised).divisor).toBe(2)
    expect(follow([{ whole: 0.05, half: 0.075 }], raised).divisor).toBe(1)
    expect(follow([{ whole: 0.09, half: 0.105 }], raised).divisor).toBe(1)
    expect(follow([{ whole: 0.05, half: 0.07 }]).divisor).toBe(1)
  })

  it('follows a raised note up again', () => {
    const quarter = toDips([[LAG / 4, 0.01], [LAG / 2, 0.01], [LAG, 0.01]]) // prettier-ignore
    expect(followOctave(raised, SHOWN, quarter, RATE, raised.readAt + FRAME_MS).divisor).toBe(4)
  })
})
