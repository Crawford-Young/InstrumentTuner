import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { DuelReveal } from '@/components/duel/DuelReveal'
import { DuelVictory } from '@/components/duel/DuelVictory'
import type { RoundResult } from '@/lib/duel/types'
import { TurnWithMatch } from '@/test/duel'

// Every Duel screen names itself with exactly one h1 (#41): DuelSetup already
// did; the turn, reveal and victory screens had none.
const result: RoundResult = {
  target: 128,
  p1Answer: 130,
  p2Answer: 90,
  p1Distance: 2,
  p2Distance: 38,
  winner: 0,
  gap: 36,
  multiplier: 2,
  damage: 72,
  defeated: false,
}

function onlyHeading(): HTMLElement {
  const headings = screen.getAllByRole('heading', { level: 1 })
  expect(headings).toHaveLength(1)
  return headings[0]
}

describe('Duel screen headings', () => {
  it('names the privacy gate after the player whose turn it is', () => {
    render(<TurnWithMatch player="P2" mode="tap" target={120} onSubmit={vi.fn()} />)
    expect(onlyHeading()).toHaveTextContent("P2's turn")
  })

  it('names the tap challenge', async () => {
    render(<TurnWithMatch player="P1" mode="tap" target={120} onSubmit={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /ready/i }))
    expect(onlyHeading()).toHaveTextContent('Tap this tempo')
  })

  it('names the guess challenge', async () => {
    render(<TurnWithMatch player="P1" mode="guess" target={120} onSubmit={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /ready/i }))
    expect(onlyHeading()).toHaveTextContent('Guess the tempo')
  })

  // Safari leaves focus on the gate's heading when Ready is clicked.
  it.each(['tap', 'guess'] as const)(
    'moves focus to a new heading for the %s challenge even when the gate heading has it',
    (mode) => {
      render(<TurnWithMatch player="P1" mode={mode} target={120} onSubmit={vi.fn()} />)
      const gate = onlyHeading()
      gate.focus()
      fireEvent.click(screen.getByRole('button', { name: /ready/i }))
      expect(onlyHeading()).not.toBe(gate)
      expect(onlyHeading()).toHaveFocus()
    },
  )

  it('names the round result for screen readers', () => {
    render(<DuelReveal result={result} onNext={vi.fn()} />)
    expect(onlyHeading()).toHaveTextContent('Round result')
  })

  it('names the end of the match', () => {
    render(
      <DuelVictory winner="P1" rounds={3} result={result} onRematch={vi.fn()} onExit={vi.fn()} />,
    )
    expect(onlyHeading()).toHaveTextContent('Match over')
  })
})
