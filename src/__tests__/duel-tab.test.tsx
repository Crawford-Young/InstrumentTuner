import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'

import { TunerApp } from '@/app/_components/TunerApp'

// The Duel tab inside the real app shell with the real hooks: what happens to focus when the
// screen changes, and to the match when the tab does.

interface FakeOscillator {
  readonly stop: ReturnType<typeof vi.fn>
}

const TAPS_PER_TURN = 4
const CLICKS_PER_LISTEN = 8

let oscillators: FakeOscillator[]
let audioTime: number
let user: UserEvent

function fakeAudioContext(): object {
  return {
    get currentTime() {
      return audioTime
    },
    sampleRate: 44100,
    state: 'running',
    destination: {},
    createOscillator: () => {
      const oscillator = {
        frequency: { value: 0 },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }
      oscillators.push(oscillator)
      return oscillator
    },
    createGain: () => ({
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }),
    close: vi.fn().mockResolvedValue(undefined),
  }
}

/** A cancelled click is one stopped again with no time: `stop()` means now. */
function cancelledClicks(): number {
  return oscillators.filter(({ stop }) => stop.mock.calls.some((args) => args.length === 0)).length
}

const press = (name: RegExp): Promise<void> => user.click(screen.getByRole('button', { name }))
const openTab = (name: RegExp): Promise<void> => user.click(screen.getByRole('tab', { name }))
const heading = (): HTMLElement => screen.getByRole('heading', { level: 1 })

async function leaveAndReturn(): Promise<void> {
  await openTab(/^tuner$/i)
  expect(heading()).toHaveTextContent('Instrument Tuner')
  await openTab(/duel/i)
}

async function startMatch(mode: RegExp): Promise<void> {
  render(<TunerApp />)
  await openTab(/duel/i)
  await press(mode)
  await press(/start match/i)
}

async function playGuess(value: number): Promise<void> {
  await press(/ready/i)
  fireEvent.change(screen.getByRole('slider', { name: /your guess/i }), { target: { value } })
  await press(/submit/i)
}

function expectFocusOn(title: string): void {
  expect(heading()).toHaveTextContent(title)
  expect(heading()).toHaveFocus()
}

beforeEach(() => {
  user = userEvent.setup()
  oscillators = []
  audioTime = 0
  vi.spyOn(Math, 'random').mockReturnValue(0.5) // target 120
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function () {
      return fakeAudioContext()
    }),
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Duel focus', () => {
  it('leaves focus on the tab when Duel opens', async () => {
    render(<TunerApp />)
    await openTab(/duel/i)
    expect(screen.getByRole('tab', { name: /duel/i })).toHaveFocus()
  })

  it('leaves focus on the tab when Duel opens from the keyboard', async () => {
    render(<TunerApp />)
    await openTab(/metronome/i)
    await user.keyboard('{ArrowRight}')
    expect(heading()).toHaveTextContent('Duel')
    expect(screen.getByRole('tab', { name: /duel/i })).toHaveFocus()
  })

  it('leaves focus on the tab when Duel reopens on a match in progress', async () => {
    await startMatch(/tap the bpm/i)
    await leaveAndReturn()
    expect(heading()).toHaveTextContent("P1's turn")
    expect(screen.getByRole('tab', { name: /duel/i })).toHaveFocus()
  })

  it('stays on the control in use while the screen does not change', async () => {
    await startMatch(/tap the bpm/i)
    await press(/ready/i)
    await press(/^tap$/i)
    expect(screen.getByRole('button', { name: /^tap$/i })).toHaveFocus()
  })

  it('moves to the heading of every new screen of a match', async () => {
    await startMatch(/guess the bpm/i)
    expectFocusOn("P1's turn")
    await press(/ready/i)
    expectFocusOn('Guess the tempo')
    await press(/submit/i)
    expectFocusOn("P2's turn")
    await playGuess(200) // 80 off against P1's 0
    expectFocusOn('Round result')
    await press(/next round/i)
    expectFocusOn("P1's turn")
    await playGuess(120)
    await playGuess(200) // 80 x2 finishes P2
    expectFocusOn('Match over')
    await press(/rematch/i)
    expectFocusOn("P1's turn")
    await playGuess(120)
    await playGuess(200)
    await press(/next round/i)
    await playGuess(120)
    await playGuess(200)
    await press(/exit/i)
    expectFocusOn('Duel')
  })

  it('moves to the tap challenge heading', async () => {
    await startMatch(/tap the bpm/i)
    await press(/ready/i)
    expectFocusOn('Tap this tempo')
  })
})

describe('a new heading and the sticky header', () => {
  const HEADER_BOTTOM = 125
  const FOCUS_RING_ROOM = 8

  function placeHeadingAt(top: number): ReturnType<typeof vi.fn> {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.tagName === 'HEADER' ? new DOMRect(0, 0, 0, HEADER_BOTTOM) : new DOMRect(0, top)
    })
    const scrollBy = vi.fn()
    vi.stubGlobal('scrollBy', scrollBy)
    return scrollBy
  }

  it('scrolls a covered heading out from under it', async () => {
    const top = 37
    const scrollBy = placeHeadingAt(top)
    await startMatch(/guess the bpm/i)
    expect(scrollBy).toHaveBeenCalledOnce()
    expect(top - scrollBy.mock.calls[0][1]).toBeGreaterThanOrEqual(HEADER_BOTTOM + FOCUS_RING_ROOM)
  })

  it('does not scroll for a heading in full view', async () => {
    const scrollBy = placeHeadingAt(HEADER_BOTTOM)
    await startMatch(/guess the bpm/i)
    expect(scrollBy).not.toHaveBeenCalled()
  })
})

describe('Duel with the metronome running', () => {
  const metronomeStop = (): HTMLElement | null =>
    screen.queryByRole('button', { name: 'Metronome at 120 BPM — stop' })

  async function startMatchOverMetronome(mode: RegExp): Promise<void> {
    render(<TunerApp />)
    await openTab(/metronome/i)
    // jsdom loads no CSS, so the phone and desktop buttons are both there.
    await user.click(screen.getAllByRole('button', { name: 'Start metronome' })[0])
    await openTab(/duel/i)
    await press(mode)
    await press(/start match/i)
    await press(/ready/i)
  }

  it('stops it for a listen', async () => {
    await startMatchOverMetronome(/guess the bpm/i)
    expect(metronomeStop()).toBeInTheDocument()
    await press(/listen/i)
    expect(metronomeStop()).not.toBeInTheDocument()
    // The listen itself plays in full.
    await press(/listen \(1 left\)/i)
    expect(screen.getByRole('button', { name: /listen \(0 left\)/i })).toBeDisabled()
  })

  it('leaves it running through a tap turn', async () => {
    await startMatchOverMetronome(/tap the bpm/i)
    for (let i = 0; i < TAPS_PER_TURN; i++) await press(/^tap$/i)
    expect(heading()).toHaveTextContent("P2's turn")
    expect(metronomeStop()).toBeInTheDocument()
  })
})

describe('Duel match across tab switches', () => {
  it('keeps the round, scores and result', async () => {
    await startMatch(/guess the bpm/i)
    await playGuess(120)
    await leaveAndReturn()
    expect(heading()).toHaveTextContent("P2's turn")
    await playGuess(200)
    await leaveAndReturn()
    expect(heading()).toHaveTextContent('Round result')
    expect(within(screen.getByTestId('hud-player-1')).getByText('80')).toBeInTheDocument()
    expect(within(screen.getByTestId('hud-player-0')).getByText('×2')).toBeInTheDocument()
  })

  it('hides a turn in progress behind the privacy gate again', async () => {
    await startMatch(/tap the bpm/i)
    await press(/ready/i)
    expect(screen.getByText('120')).toBeInTheDocument()
    await leaveAndReturn()
    expect(heading()).toHaveTextContent("P1's turn")
    expect(screen.queryByText('120')).not.toBeInTheDocument()
    await press(/ready/i)
    expect(screen.getByText('120')).toBeInTheDocument()
  })

  it('starts the taps over, so time spent away is not counted as a beat', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(0)
    const tapAt = (ms: number): void => {
      now.mockReturnValue(ms)
      const button = screen.getByRole('button', { name: /^tap$/i })
      const click = createEvent.click(button)
      Object.defineProperty(click, 'timeStamp', { value: ms })
      fireEvent(button, click)
    }
    await startMatch(/tap the bpm/i)
    await press(/ready/i)
    tapAt(0)
    await leaveAndReturn()
    await press(/ready/i)
    expect(screen.getByText('0/4 taps')).toBeInTheDocument()

    // Both players tap a steady 120 after P1's ten seconds away.
    for (let i = 0; i < TAPS_PER_TURN; i++) tapAt(10_000 + i * 500)
    expect(heading()).toHaveTextContent("P2's turn")
    await press(/ready/i)
    for (let i = 0; i < TAPS_PER_TURN; i++) tapAt(20_000 + i * 500)
    expect(within(screen.getByTestId('hud-player-0')).getByText('160')).toBeInTheDocument()
    expect(within(screen.getByTestId('hud-player-1')).getByText('160')).toBeInTheDocument()
  })

  it('starts each turn with no taps', async () => {
    await startMatch(/tap the bpm/i)
    await press(/ready/i)
    for (let i = 0; i < TAPS_PER_TURN; i++) await press(/^tap$/i)
    await press(/ready/i)
    expect(screen.getByText('0/4 taps')).toBeInTheDocument()
  })

  it('silences the clicks and does not give the listen back', async () => {
    await startMatch(/guess the bpm/i)
    await press(/ready/i)
    await press(/listen/i)
    expect(oscillators).toHaveLength(CLICKS_PER_LISTEN)
    expect(cancelledClicks()).toBe(0)

    audioTime = 0.2 // the first click has sounded, the second is due at 0.5
    await leaveAndReturn()
    expect(cancelledClicks()).toBe(CLICKS_PER_LISTEN - 1)
    await press(/ready/i)
    await press(/listen \(1 left\)/i)

    await leaveAndReturn()
    await press(/ready/i)
    expect(screen.getByRole('button', { name: /listen \(0 left\)/i })).toBeDisabled()
    expect(oscillators).toHaveLength(2 * CLICKS_PER_LISTEN)
  })

  it('keeps the guess, and starts the other player fresh', async () => {
    await startMatch(/guess the bpm/i)
    await press(/ready/i)
    await press(/listen/i)
    fireEvent.change(screen.getByRole('slider', { name: /your guess/i }), {
      target: { value: 97 },
    })
    await leaveAndReturn()
    await press(/ready/i)
    expect(screen.getByRole('slider', { name: /your guess/i })).toHaveValue('97')
    await press(/submit/i)
    await press(/ready/i)
    expect(screen.getByRole('slider', { name: /your guess/i })).toHaveValue('120')
    expect(screen.getByRole('button', { name: /^listen$/i })).toBeEnabled()
  })
})
