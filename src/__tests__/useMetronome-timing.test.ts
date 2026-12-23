import { Activity, createElement, type ReactNode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useMetronome, type MetronomeState } from '@/hooks/useMetronome'

const ACCENT_HZ = 1200

interface FakeClick {
  readonly time: number
  readonly scheduledAt: number
  readonly isAccent: boolean
  cancelled: boolean
}

let clicks: FakeClick[] = []
let contexts: FakeAudioContext[] = []
let initialState: AudioContextState = 'running'

/** An audio clock that follows the fake wall clock while the context is running. */
class FakeAudioContext {
  readonly sampleRate = 48000
  readonly destination = {}
  readonly close = vi.fn().mockResolvedValue(undefined)
  readonly resume = vi.fn().mockResolvedValue(undefined)
  private stateNow: AudioContextState = initialState
  private elapsedMs = 0
  private runningSince = Date.now()

  constructor() {
    contexts.push(this)
  }

  get state(): AudioContextState {
    return this.stateNow
  }

  set state(next: AudioContextState) {
    this.elapsedMs = this.currentTime * 1000
    this.runningSince = Date.now()
    this.stateNow = next
  }

  get currentTime(): number {
    const running = this.stateNow === 'running' ? Date.now() - this.runningSince : 0
    return (this.elapsedMs + running) / 1000
  }

  createGain() {
    return {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }
  }

  createOscillator() {
    const frequency = { value: 0 }
    let click: FakeClick
    return {
      frequency,
      connect: vi.fn(),
      start: (time: number) => {
        click = {
          time,
          scheduledAt: this.currentTime,
          isAccent: frequency.value === ACCENT_HZ,
          cancelled: false,
        }
        clicks.push(click)
      },
      stop: (time?: number) => {
        if (time === undefined) click.cancelled = true
      },
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  clicks = []
  contexts = []
  initialState = 'running'
  vi.stubGlobal('AudioContext', FakeAudioContext)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

/** The page stops running while the audio clock carries on. */
function freeze(ms: number): void {
  vi.setSystemTime(Date.now() + ms)
}

function startAt(bpm: number) {
  const { result } = renderHook(() => useMetronome())
  act(() => result.current.setBpm(bpm))
  act(() => result.current.start())
  return result
}

function setHidden(hidden: boolean): void {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden)
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

/** Hide the page: from now on its timers fire on whole seconds only. */
function hidePage(): void {
  const setUnthrottled = globalThis.setTimeout
  vi.stubGlobal('setTimeout', (run: (...args: unknown[]) => void, ms = 0, ...args: unknown[]) => {
    const due = Math.ceil((Date.now() + ms) / 1000) * 1000
    return setUnthrottled(run, due - Date.now(), ...args)
  })
  setHidden(true)
}

/** Clicks whose time has come; the ones queued further ahead can still be taken back. */
function heard(): FakeClick[] {
  const now = contexts.at(-1)?.currentTime ?? 0
  return clicks.filter((click) => !click.cancelled && click.time <= now)
}

function expectOnTime(beats: readonly FakeClick[]): void {
  beats.forEach((beat) => expect(beat.time).toBeGreaterThanOrEqual(beat.scheduledAt))
}

/** Heard clicks as `time` or, for an accent, `time*`. */
function score(): string {
  return heard()
    .map((click) => `${Number(click.time.toFixed(3))}${click.isAccent ? '*' : ''}`)
    .join(' ')
}

describe('steady tempo', () => {
  it.each([40, 120, 187, 240])('does not drift over 5 minutes at %i BPM', (bpm) => {
    startAt(bpm)
    advance(5 * 60 * 1000)
    const beats = heard()
    expect(beats.length).toBeGreaterThanOrEqual(5 * bpm)
    beats.forEach((beat, i) => {
      expect(beat.time).toBeCloseTo((i * 60) / bpm, 6)
      expect(beat.isAccent).toBe(i % 4 === 0)
    })
  })
})

describe('in a hidden tab, with timers held to one per second', () => {
  it.each([40, 120, 240])('plays every beat on the grid at %i BPM', (bpm) => {
    startAt(bpm)
    advance(1130)
    hidePage()
    advance(60_000)
    const beats = heard()
    expect(beats).toHaveLength(Math.floor((61.13 * bpm) / 60) + 1)
    expectOnTime(beats)
    beats.forEach((beat, i) => {
      expect(beat.time).toBeCloseTo((i * 60) / bpm, 6)
      expect(beat.isAccent).toBe(i % 4 === 0)
    })
  })

  it('keeps every beat after a tempo change between two timers', () => {
    const metronome = startAt(120)
    advance(1130)
    hidePage()
    advance(4000)
    act(() => metronome.current.setBpm(240))
    advance(2000)
    // Beat 5.0 is the last one heard at 120 BPM.
    expect(score()).toBe('0* 0.5 1 1.5 2* 2.5 3 3.5 4* 4.5 5 5.25 5.5* 5.75 6 6.25 6.5* 6.75 7')
  })

  it('keeps every beat after a time signature change between two timers', () => {
    const metronome = startAt(120)
    advance(1130)
    hidePage()
    advance(2000)
    act(() => metronome.current.setBeatsPerMeasure(3))
    advance(3000)
    expect(score()).toBe('0* 0.5 1 1.5 2* 2.5 3 3.5* 4 4.5 5* 5.5 6')
  })

  it('loses nothing when the timer already set is held up too', () => {
    startAt(240)
    advance(1130)
    setHidden(true)
    freeze(1000)
    advance(1000)
    expect(heard()).toHaveLength(13)
    expectOnTime(heard())
  })

  // A busy page runs its once-a-second timer late, so the gap grows to almost two seconds.
  it('loses nothing when a timer held to one per second also runs late', () => {
    startAt(240)
    advance(1130)
    hidePage()
    advance(3000)
    freeze(850)
    advance(1000)
    expect(heard()).toHaveLength(24)
    expectOnTime(heard())
  })

  it('stops listening once unmounted', () => {
    const added = vi.spyOn(document, 'addEventListener')
    const removed = vi.spyOn(document, 'removeEventListener')
    const { unmount } = renderHook(() => useMetronome())
    const listener = added.mock.calls.find(([type]) => type === 'visibilitychange')
    unmount()
    expect(removed.mock.calls).toContainEqual(listener)
  })

  it('lights each beat from the queue once the page is back', () => {
    const metronome = startAt(120)
    advance(1130)
    setHidden(true)
    setHidden(false)
    advance(400)
    expect(metronome.current.currentBeat).toBe(3)
    advance(500)
    expect(metronome.current.currentBeat).toBe(0)
  })

  it.each([
    {
      change: 'tempo',
      act: (m: MetronomeState) => m.setBpm(60),
      expected: '0* 0.5 1 2 3*',
    },
    {
      change: 'time signature',
      act: (m: MetronomeState) => m.setBeatsPerMeasure(3),
      expected: '0* 0.5 1 1.5* 2 2.5 3*',
    },
    { change: 'Stop', act: (m: MetronomeState) => m.stop(), expected: '0* 0.5 1' },
  ])('$change back on the page acts on every queued beat', ({ act: change, expected }) => {
    const metronome = startAt(120)
    advance(1130)
    setHidden(true)
    setHidden(false)
    act(() => change(metronome.current))
    advance(2000)
    expect(score()).toBe(expected)
  })

  it('stays silent when hidden while stopped', () => {
    renderHook(() => useMetronome())
    setHidden(true)
    expect(contexts).toHaveLength(0)
  })

  it('is silent as soon as it is stopped', () => {
    const metronome = startAt(240)
    advance(1130)
    hidePage()
    advance(3000)
    act(() => metronome.current.stop())
    advance(5000)
    expect(heard().at(-1)?.time).toBeCloseTo(4)
  })
})

describe('after a freeze', () => {
  it('skips the missed beats and stays on the grid, beat numbers included', () => {
    const metronome = startAt(120)
    advance(1100)
    freeze(1500)
    advance(1450)
    // 1.5, 2 and 2.5 s were missed; 2 s was the downbeat, so 3 s is beat 3.
    expect(score()).toBe('0* 0.5 1 3 3.5 4*')
    expect(metronome.current.currentBeat).toBe(0)
  })

  it('shows the beat number that belongs to the grid', () => {
    const metronome = startAt(120)
    advance(1100)
    freeze(1500)
    advance(450)
    expect(metronome.current.currentBeat).toBe(2)
  })

  it('returns from a minute away without a burst', () => {
    startAt(240)
    advance(1000)
    const before = heard().length
    freeze(60_000)
    advance(1000)
    const after = heard().slice(before)
    expect(after.length).toBeLessThanOrEqual(5)
    after.forEach((click) => expect(click.time).toBeGreaterThanOrEqual(click.scheduledAt))
  })

  // The browser can deliver a click before the scheduler's overdue timer.
  it.each([
    { ms: 1000, expected: '0* 0.5 1 2.5* 3 3.5 4*' },
    { ms: 1500, expected: '0* 0.5 1 3* 3.5 4 4.5*' },
    { ms: 2000, expected: '0* 0.5 1 3.5* 4 4.5 5*' },
  ])('starts a new time signature on the next grid beat after $ms ms', ({ ms, expected }) => {
    const metronome = startAt(120)
    advance(1100)
    freeze(ms)
    act(() => metronome.current.setBeatsPerMeasure(3))
    advance(1950)
    expect(score()).toBe(expected)
  })

  it.each([
    { ms: 1500, bpm: 60, expected: '0* 0.5 1 3.5 4.5' },
    { ms: 1500, bpm: 120, expected: '0* 0.5 1 3 3.5 4* 4.5' },
    { ms: 2000, bpm: 60, expected: '0* 0.5 1 4 5*' },
  ])('counts a change to $bpm BPM from the last grid beat after $ms ms', (testCase) => {
    const metronome = startAt(120)
    advance(1100)
    freeze(testCase.ms)
    act(() => metronome.current.setBpm(testCase.bpm))
    advance(1950)
    expect(score()).toBe(testCase.expected)
  })

  it('stays on the grid when the tempo is set again once the beats were skipped', () => {
    const metronome = startAt(40)
    advance(1600)
    freeze(3100)
    advance(100)
    act(() => metronome.current.setBpm(40))
    advance(3000)
    expect(score()).toBe('0* 1.5 6* 7.5')
  })

  it('does not count a downbeat nobody heard as the first of a new measure', () => {
    const metronome = startAt(120)
    advance(1600)
    freeze(700)
    advance(50)
    act(() => metronome.current.setBeatsPerMeasure(3))
    advance(1700)
    expect(score()).toBe('0* 0.5 1 1.5 2.5* 3 3.5 4*')
  })

  it('still plays a beat it is only a few milliseconds late for', () => {
    startAt(120)
    advance(400)
    freeze(85)
    // The next check comes 25 ms later, at 0.51 s, for the beat at 0.5 s.
    advance(600)
    const [, second, third] = heard()
    expect(second.time).toBeGreaterThanOrEqual(second.scheduledAt)
    expect(second.time).toBeLessThan(0.52)
    expect(third.time).toBeCloseTo(1)
  })
})

describe('changing the time signature while playing', () => {
  it('makes the next beat the downbeat, even when it was already queued', () => {
    const metronome = startAt(120)
    advance(1450)
    act(() => metronome.current.setBeatsPerMeasure(3))
    advance(2100)
    expect(score()).toBe('0* 0.5 1 1.5* 2 2.5 3* 3.5')
    expect(metronome.current.currentBeat).toBe(1)
  })

  it('does not accent twice when the queued beat was already a downbeat', () => {
    const metronome = startAt(120)
    advance(1950)
    act(() => metronome.current.setBeatsPerMeasure(3))
    advance(1700)
    expect(score()).toBe('0* 0.5 1 1.5 2* 2.5 3 3.5*')
    expect(metronome.current.currentBeat).toBe(0)
  })

  it('counts a downbeat that has just sounded as the first of the new measure', () => {
    const metronome = startAt(120)
    advance(2100)
    act(() => metronome.current.setBeatsPerMeasure(3))
    advance(500)
    expect(metronome.current.currentBeat).toBe(1)
    advance(1100)
    expect(score()).toBe('0* 0.5 1 1.5 2* 2.5 3 3.5*')
  })

  it('gives one downbeat however many times it changes between two beats', () => {
    const metronome = startAt(120)
    advance(1100)
    act(() => metronome.current.setBeatsPerMeasure(3))
    advance(330)
    act(() => metronome.current.setBeatsPerMeasure(2))
    advance(1100)
    expect(score()).toBe('0* 0.5 1 1.5* 2 2.5*')
  })
})

describe('changing the tempo while playing', () => {
  it.each([
    { from: 60, to: 180, at: 1100, expected: '0* 1 1.333 1.667 2*' },
    { from: 120, to: 60, at: 1100, expected: '0* 0.5 1 2' },
    { from: 120, to: 90, at: 1460, expected: '0* 0.5 1 1.667 2.333*' },
  ])('$from to $to BPM applies from the last beat heard', ({ from, to, at, expected }) => {
    const metronome = startAt(from)
    advance(at)
    act(() => metronome.current.setBpm(to))
    advance(expected.endsWith('*') ? 900 : 1000)
    expect(score()).toBe(expected)
  })

  it('does not light a beat that was put off', () => {
    const metronome = startAt(120)
    advance(1450)
    act(() => metronome.current.setBpm(60))
    advance(400)
    expect(metronome.current.currentBeat).toBe(2)
  })

  it('plays at once when the new interval has already passed', () => {
    const metronome = startAt(40)
    advance(2400)
    act(() => metronome.current.setBpm(240))
    advance(390)
    expect(score()).toBe('0* 1.5 2.4 2.65')
  })

  it('stays even while the slider is dragged', () => {
    const metronome = startAt(60)
    advance(1100)
    for (let bpm = 60; bpm <= 240; bpm += 2) {
      act(() => metronome.current.setBpm(bpm))
      advance(10)
    }
    for (let bpm = 240; bpm >= 60; bpm -= 2) {
      act(() => metronome.current.setBpm(bpm))
      advance(10)
    }
    advance(3000)
    const beats = heard()
    beats.slice(1).forEach((beat, i) => {
      const gap = beat.time - beats[i].time
      expect(gap).toBeGreaterThan(0.249)
      expect(gap).toBeLessThan(1.001)
      expect(beat.time).toBeGreaterThanOrEqual(beat.scheduledAt)
      expect(beat.isAccent).toBe((i + 1) % 4 === 0)
    })
  })

  it('keeps a pending new downbeat', () => {
    const metronome = startAt(120)
    advance(1100)
    act(() => metronome.current.setBeatsPerMeasure(3))
    act(() => metronome.current.setBpm(60))
    advance(1950)
    expect(score()).toBe('0* 0.5 1 2* 3')
  })

  it('leaves one first beat when the context has not started yet', () => {
    initialState = 'suspended'
    const metronome = startAt(120)
    act(() => metronome.current.setBpm(60))
    contexts[0].state = 'running'
    advance(1050)
    expect(score()).toBe('0* 1')
  })

  it('schedules nothing when stopped', () => {
    const metronome = startAt(120)
    act(() => metronome.current.stop())
    const before = clicks.length
    act(() => metronome.current.setBpm(90))
    act(() => metronome.current.setBeatsPerMeasure(3))
    advance(1000)
    expect(clicks).toHaveLength(before)
  })
})

describe('one scheduler', () => {
  it('a second start restarts the count instead of adding a scheduler', () => {
    const metronome = startAt(120)
    advance(700)
    act(() => metronome.current.start())
    advance(1050)
    expect(score()).toBe('0* 0.5 0.7* 1.2 1.7')
    act(() => metronome.current.stop())
    expect(vi.getTimerCount()).toBe(0)
  })

  it('lights nothing once stopped, not even for a click too close to cancel', () => {
    const metronome = startAt(120)
    advance(1498)
    act(() => metronome.current.stop())
    advance(100)
    expect(metronome.current.currentBeat).toBe(0)
  })

  it('lights nothing once stopped, not even for a beat from before a freeze', () => {
    const metronome = startAt(120)
    advance(1450)
    freeze(1000)
    // The browser can deliver both clicks before the overdue timers.
    act(() => metronome.current.setBpm(120))
    act(() => metronome.current.stop())
    advance(100)
    expect(metronome.current.currentBeat).toBe(0)
  })

  it('counts nothing from before Stop', () => {
    const metronome = startAt(120)
    advance(700)
    act(() => metronome.current.stop())
    contexts[0].state = 'suspended'
    act(() => metronome.current.start())
    act(() => metronome.current.setBpm(60))
    contexts[0].state = 'running'
    advance(1100)
    expect(score()).toBe('0* 0.5 0.7* 1.7')
  })

  it('forgets the timers of beats already shown', () => {
    const metronome = startAt(240)
    advance(60_000)
    const cleared = vi.spyOn(globalThis, 'clearTimeout')
    act(() => metronome.current.stop())
    expect(cleared.mock.calls.length).toBeLessThan(5)
  })
})

describe('a context that is not running', () => {
  it('lights each beat when it sounds, however late the audio starts', () => {
    initialState = 'suspended'
    const metronome = startAt(120)
    advance(700)
    expect(metronome.current.currentBeat).toBe(0)
    contexts[0].state = 'running'
    advance(450)
    expect(metronome.current.currentBeat).toBe(0)
    advance(100)
    expect(metronome.current.currentBeat).toBe(1)
  })

  it.each(['suspended', 'interrupted'] as const)('start resumes one that is %s', (state) => {
    initialState = state
    startAt(120)
    expect(contexts[0].resume).toHaveBeenCalled()
  })

  it('lights the beats heard after an interruption while hidden', () => {
    const metronome = startAt(240)
    advance(1100)
    setHidden(true)
    contexts[0].state = 'interrupted'
    advance(3000)
    contexts[0].state = 'running'
    setHidden(false)
    // The clock stood at 1.1 s, so these are the beats at 1.25, 1.5, 1.75 and 2 s.
    for (const beat of [1, 2, 3, 0]) {
      advance(beat === 1 ? 200 : 250)
      expect(metronome.current.currentBeat).toBe(beat)
    }
  })

  it('is resumed when it is interrupted mid-play', () => {
    startAt(120)
    advance(1000)
    expect(contexts[0].resume).not.toHaveBeenCalled()
    contexts[0].state = 'interrupted'
    advance(50)
    expect(contexts[0].resume).toHaveBeenCalled()
  })
})

describe('effects re-run on a kept component', () => {
  it('hiding stops the metronome, and showing it again can start on a new context', () => {
    let mode: 'visible' | 'hidden' = 'visible'
    const wrapper = (props: { readonly children: ReactNode }) =>
      createElement(Activity, { ...props, mode })
    const { result, rerender } = renderHook(() => useMetronome(), { wrapper })
    act(() => result.current.start())

    mode = 'hidden'
    rerender()
    advance(5000)
    expect(contexts[0].close).toHaveBeenCalledTimes(1)

    mode = 'visible'
    rerender()
    expect(result.current.isPlaying).toBe(false)
    act(() => result.current.start())
    expect(contexts).toHaveLength(2)
  })
})
