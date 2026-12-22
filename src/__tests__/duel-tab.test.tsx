import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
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

  it('keeps the taps already made', async () => {
    await startMatch(/tap the bpm/i)
    await press(/ready/i)
    for (let i = 1; i < TAPS_PER_TURN; i++) await press(/^tap$/i)
    await leaveAndReturn()
    await press(/ready/i)
    expect(screen.getByText('3/4 taps')).toBeInTheDocument()
    await press(/^tap$/i)
    expect(heading()).toHaveTextContent("P2's turn")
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
