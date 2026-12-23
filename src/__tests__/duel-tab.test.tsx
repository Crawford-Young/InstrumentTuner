import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'

import { TunerApp } from '@/app/_components/TunerApp'
import { look, press as pressAs, setUpDuel } from '@/test/duel'

// The Duel tab inside the real app shell with the real hooks: what happens to focus when the
// screen changes, to a press too many, and to the match when the tab or the page is left.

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

const press = (name: RegExp): Promise<void> => pressAs(name, user)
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

setUpDuel()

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

describe('Duel press too many', () => {
  // The second press of a double tap, and a tap that follows the last one on the beat at 120 BPM.
  const EXTRA_PRESS_MS = [120, 500]

  /** Press `name` again so soon that the player cannot have seen the screen it is on. */
  async function pressExtra(name: RegExp, afterMs: number): Promise<void> {
    vi.advanceTimersByTime(afterMs)
    await user.click(screen.getByRole('button', { name }))
  }

  async function tapTurn(): Promise<void> {
    await press(/ready/i)
    for (let i = 0; i < TAPS_PER_TURN; i++) await press(/^tap$/i)
  }

  it.each(EXTRA_PRESS_MS)('skips no screen of a tap round, %i ms late', async (ms) => {
    await startMatch(/tap the bpm/i)
    await pressExtra(/ready/i, ms)
    expectFocusOn("P1's turn")
    await tapTurn()
    await pressExtra(/ready/i, ms)
    expectFocusOn("P2's turn")
    await tapTurn()
    await pressExtra(/next round/i, ms)
    expectFocusOn('Round result')
    await press(/next round/i)
    expectFocusOn("P1's turn")
  })

  it.each(EXTRA_PRESS_MS)('spends no listen and submits no guess, %i ms late', async (ms) => {
    await startMatch(/guess the bpm/i)
    for (const name of [/listen/i, /submit/i]) {
      await press(/ready/i)
      await pressExtra(name, ms)
      expectFocusOn('Guess the tempo')
      expect(oscillators).toHaveLength(0)
      await leaveAndReturn()
    }
    await press(/ready/i)
    await press(/listen/i)
    // The same screen, so the replay is not held up.
    await pressExtra(/listen \(1 left\)/i, ms)
    expect(oscillators).toHaveLength(2 * CLICKS_PER_LISTEN)
  })

  it.each(EXTRA_PRESS_MS)(
    'neither replays nor restarts a finished match, %i ms late',
    async (ms) => {
      await startMatch(/guess the bpm/i)
      await playGuess(120)
      await playGuess(200)
      await press(/next round/i)
      await playGuess(120)
      await playGuess(200)
      await pressExtra(/rematch/i, ms)
      await user.click(screen.getByRole('button', { name: /exit/i }))
      expectFocusOn('Match over')
      await press(/exit/i)
      await pressExtra(/start match/i, ms)
      expectFocusOn('Duel')
    },
  )

  it.each(EXTRA_PRESS_MS)('leaves it out of the tempo, %i ms after Ready', async (ms) => {
    await startMatch(/tap the bpm/i)
    for (const player of ['P1', 'P2']) {
      expect(heading()).toHaveTextContent(`${player}'s turn`)
      await press(/ready/i)
      await pressExtra(/^tap$/i, ms)
      expect(screen.getByText('0/4 taps')).toBeInTheDocument()
      expectFocusOn('Tap this tempo')
      look()
      for (let i = 0; i < TAPS_PER_TURN; i++) await pressExtra(/^tap$/i, 500)
    }
    expect(screen.getByText('P1 120 · off 0')).toBeInTheDocument()
    expect(screen.getByText('P2 120 · off 0')).toBeInTheDocument()
  })

  it('ignores an early Enter, then takes the first one after the pause', async () => {
    await startMatch(/tap the bpm/i)
    vi.advanceTimersByTime(EXTRA_PRESS_MS[0])
    screen.getByRole('button', { name: /ready/i }).focus()
    await user.keyboard('{Enter}')
    expect(heading()).toHaveTextContent("P1's turn")
    look()
    await user.keyboard('{Enter}')
    expectFocusOn('Tap this tempo')
  })
})

describe('Duel match across page changes', () => {
  /** What a link to another page and Back do: the app unmounts, but the scripts stay loaded. */
  async function leavePageAndReturn(): Promise<void> {
    cleanup()
    render(<TunerApp />)
    await openTab(/duel/i)
  }

  it('keeps the round, scores and result', async () => {
    await startMatch(/guess the bpm/i)
    await playGuess(120)
    await leavePageAndReturn()
    expect(heading()).toHaveTextContent("P2's turn")
    await playGuess(200)
    await leavePageAndReturn()
    expect(heading()).toHaveTextContent('Round result')
    expect(within(screen.getByTestId('hud-player-1')).getByText('80')).toBeInTheDocument()
  })

  it('hides the tempo of a turn in progress, and drops its taps', async () => {
    await startMatch(/tap the bpm/i)
    await press(/ready/i)
    await press(/^tap$/i)
    await leavePageAndReturn()
    expect(heading()).toHaveTextContent("P1's turn")
    expect(screen.queryByText('120')).not.toBeInTheDocument()
    await press(/ready/i)
    expect(screen.getByText('0/4 taps')).toBeInTheDocument()
  })

  it('comes back silent, with the listen still spent', async () => {
    await startMatch(/guess the bpm/i)
    await press(/ready/i)
    await press(/listen/i)
    await leavePageAndReturn()
    expect(cancelledClicks()).toBeGreaterThan(0)
    expect(oscillators).toHaveLength(CLICKS_PER_LISTEN)
    await press(/ready/i)
    expect(screen.getByRole('button', { name: /listen \(1 left\)/i })).toBeEnabled()
    expect(oscillators).toHaveLength(CLICKS_PER_LISTEN)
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
    tapAt(5_000)
    expect(screen.getByText('1/4 taps')).toBeInTheDocument()
    await leaveAndReturn()
    await press(/ready/i)
    expect(screen.getByText('0/4 taps')).toBeInTheDocument()

    // Both players tap a steady 120 after P1's ten seconds away.
    for (let i = 0; i < TAPS_PER_TURN; i++) tapAt(15_000 + i * 500)
    expect(heading()).toHaveTextContent("P2's turn")
    await press(/ready/i)
    for (let i = 0; i < TAPS_PER_TURN; i++) tapAt(25_000 + i * 500)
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
