'use client'

import type { ReactElement } from 'react'
import type { DuelMatch } from '@/hooks/useDuelMatch'
import { STARTING_HP, type PlayerIndex } from '@/lib/duel/types'
import { DuelSetup } from './DuelSetup'
import { DuelTurn } from './DuelTurn'
import { DuelReveal } from './DuelReveal'
import { DuelVictory } from './DuelVictory'
import { DuelHud } from './DuelHud'
import { useScreenFocus } from './useScreenFocus'

export interface DuelPanelProps {
  readonly match: DuelMatch
  /** Called when a player listens to the target: anything else making a sound should stop. */
  readonly onListen: () => void
}

export function DuelPanel({ match, onListen }: DuelPanelProps): ReactElement {
  const { state, startMatch, submit, nextRound, rematch, resetToSetup } = match
  const screenRef = useScreenFocus(state.phase)

  if (state.phase === 'setup') {
    return (
      <div ref={screenRef} className="flex w-full flex-col items-center">
        <DuelSetup onStart={startMatch} />
      </div>
    )
  }

  const turn = {
    mode: state.mode,
    target: state.target,
    guess: state.guess,
    listensLeft: state.listensLeft,
    onGuess: match.setGuess,
    onListen: () => {
      onListen()
      match.spendListen()
    },
    onSubmit: submit,
  }

  const activePlayer: PlayerIndex | null =
    state.phase === 'p1-turn' ? 0 : state.phase === 'p2-turn' ? 1 : null

  const content = (() => {
    switch (state.phase) {
      case 'p1-turn':
        return <DuelTurn key={`p1-${state.roundNumber}`} player="P1" {...turn} />
      case 'p2-turn':
        return <DuelTurn key={`p2-${state.roundNumber}`} player="P2" {...turn} />
      case 'reveal':
        /* v8 ignore next */
        if (!state.lastResult) return null
        return <DuelReveal result={state.lastResult} onNext={nextRound} />
      case 'victory': {
        /* v8 ignore next */
        if (!state.lastResult) return null
        const winner = state.lastResult.winner === 0 ? 'P1' : 'P2'
        return (
          <DuelVictory
            winner={winner}
            rounds={state.roundNumber}
            result={state.lastResult}
            onRematch={rematch}
            onExit={resetToSetup}
          />
        )
      }
      /* v8 ignore next 2 */
      default:
        return null
    }
  })()

  return (
    <div ref={screenRef} className="flex w-full max-w-md flex-col items-center gap-6">
      <DuelHud players={state.players} activePlayer={activePlayer} startingHp={STARTING_HP} />
      <div className="flex w-full flex-col items-center rounded-2xl border border-border bg-surface p-6 px-[min(1.5rem,8vw)] shadow-sm">
        {content}
      </div>
    </div>
  )
}
