import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DuelMatch } from '@/hooks/useDuelMatch'
import type { DuelState, RoundResult } from '@/lib/duel/types'

import { DuelPanel } from '@/components/duel/DuelPanel'

const baseState: DuelState = {
  phase: 'setup',
  mode: 'tap',
  target: 120,
  players: [
    { hp: 160, wins: 0, multiplier: 1 },
    { hp: 160, wins: 0, multiplier: 1 },
  ],
  p1Answer: null,
  p2Answer: null,
  lastResult: null,
  roundNumber: 1,
  guess: 120,
  listensLeft: 2,
}

const result: RoundResult = {
  target: 120,
  p1Answer: 120,
  p2Answer: 140,
  p1Distance: 0,
  p2Distance: 20,
  winner: 0,
  gap: 20,
  multiplier: 1,
  damage: 20,
  defeated: false,
}

function makeMatch(state: DuelState): DuelMatch {
  return {
    state,
    startMatch: vi.fn(),
    setGuess: vi.fn(),
    spendListen: vi.fn(),
    submit: vi.fn(),
    nextRound: vi.fn(),
    rematch: vi.fn(),
    resetToSetup: vi.fn(),
  }
}

describe('DuelPanel phases', () => {
  it('hides the HUD on setup', () => {
    const match = makeMatch({ ...baseState, phase: 'setup' })
    render(<DuelPanel match={match} onListen={vi.fn()} />)
    expect(screen.queryByTestId('hud-player-0')).not.toBeInTheDocument()
  })

  it('renders P2 turn with HUD active on player 2', () => {
    const match = makeMatch({ ...baseState, phase: 'p2-turn' })
    render(<DuelPanel match={match} onListen={vi.fn()} />)
    expect(screen.getByText(/P2's turn/i)).toBeInTheDocument()
    expect(screen.getByTestId('hud-player-1')).toHaveAttribute('data-active', 'true')
  })

  it('renders the reveal screen with HUD inactive', () => {
    const match = makeMatch({ ...baseState, phase: 'reveal', lastResult: result })
    render(<DuelPanel match={match} onListen={vi.fn()} />)
    expect(screen.getByText(/P1 wins/i)).toBeInTheDocument()
    expect(screen.getByTestId('hud-player-0')).toHaveAttribute('data-active', 'false')
  })

  it('renders victory for P1 when winner is 0', () => {
    const match = makeMatch({
      ...baseState,
      phase: 'victory',
      roundNumber: 4,
      lastResult: { ...result, defeated: true, winner: 0 },
    })
    render(<DuelPanel match={match} onListen={vi.fn()} />)
    expect(screen.getByText(/P1 wins/i)).toBeInTheDocument()
    expect(screen.getByText(/4 rounds/i)).toBeInTheDocument()
    expect(screen.getByText(/Final round · Target 120/i)).toBeInTheDocument()
    expect(screen.getByText(/P1 120 · off 0/)).toBeInTheDocument()
    expect(screen.getByText(/P2 140 · off 20/)).toBeInTheDocument()
    expect(screen.getByText(/^20 gap × 1 = 20 damage$/)).toBeInTheDocument()
  })

  it('renders victory for P2 and Exit calls resetToSetup', async () => {
    const match = makeMatch({
      ...baseState,
      phase: 'victory',
      roundNumber: 6,
      lastResult: { ...result, defeated: true, winner: 1 },
    })
    render(<DuelPanel match={match} onListen={vi.fn()} />)
    expect(screen.getByText(/P2 wins/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /exit/i }))
    expect(match.resetToSetup).toHaveBeenCalledOnce()
  })
})
