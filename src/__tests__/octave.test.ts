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
  const CLOSE: Frame = { whole: 0.01, half: 0.15 }
  const APART: Frame = { whole: 0.01, half: 0.4 }
  const UNCLEAR: Frame = { whole: 0.2, half: 0.4 }

  const FRAME_MS = 20
  const PROOF = 11 // frames, so 200 ms from the first to the last
  const SETTLED = 7 // the first number of close frames that takes longer than 120 ms

  const follow = (frames: readonly Frame[], from = NEW_NOTE, frameMs = FRAME_MS): OctaveState =>
    frames.reduce((state, { whole, half, freq = SHOWN }) => {
      const lag = RATE / freq
      const dips = toDips([[lag / 2, half], [lag, whole]]) // prettier-ignore
      return followOctave(state, freq, dips, RATE, state.readAt + frameMs)
    }, from)
  const times = (count: number, frame: Frame): Frame[] => Array.from({ length: count }, () => frame)
  const raised = follow(times(PROOF, ALIKE))

  it('raises a note once half its period has been as good for 200 ms', () => {
    expect(follow(times(PROOF - 1, ALIKE)).divisor).toBe(1)
    expect(raised).toMatchObject({ freq: SHOWN, divisor: 2 })
  })

  it('measures that in time, not in frames', () => {
    expect(follow(times(3, ALIKE), NEW_NOTE, 100).divisor).toBe(2)
    expect(follow(times(20, ALIKE), NEW_NOTE, 10).divisor).toBe(1)
  })

  it.each([
    ['a frame where it is not', APART],
    ['a frame where it is only close', CLOSE],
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

  it('leaves a note alone when half its period came close for a while first', () => {
    expect(follow([APART, ...times(SETTLED, CLOSE), ...times(3 * PROOF, ALIKE)]).divisor).toBe(1)
    expect(follow([APART, ...times(SETTLED - 1, CLOSE), ...times(PROOF, ALIKE)]).divisor).toBe(2)
    expect(follow([APART, ...times(2, CLOSE), ...times(PROOF, ALIKE)], NEW_NOTE, 100).divisor).toBe(
      1,
    )
  })

  const settled = follow([APART, ...times(SETTLED, CLOSE)])

  it('remembers that through a silence, whose length does not count', () => {
    expect(follow(times(PROOF, ALIKE), restartNote(settled, 5000)).divisor).toBe(1)
    const unsettled = restartNote(follow([APART, CLOSE]), 5000)
    expect(follow([CLOSE, ...times(PROOF, ALIKE)], unsettled).divisor).toBe(2)
  })

  it('forgets it when the half period is far off, and not in sound too unclear to tell', () => {
    expect(follow([APART, ...times(PROOF, ALIKE)], settled).divisor).toBe(2)
    expect(follow([UNCLEAR, ...times(PROOF, ALIKE)], settled).divisor).toBe(1)
  })

  it('forgets it for another note, and not for a bent one', () => {
    const played = (ratio: number): Frame[] => times(PROOF, { ...ALIKE, freq: SHOWN * ratio })
    expect(follow(played(1.06), settled).divisor).toBe(2)
    expect(follow(played(1.03), settled).divisor).toBe(1)
    expect(follow([{ ...APART, freq: SHOWN * 1.06 }], raised).divisor).toBe(1)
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
