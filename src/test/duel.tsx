import type { ReactElement } from 'react'
import { DuelPanel } from '@/components/duel/DuelPanel'
import { DuelTurn, type DuelTurnProps } from '@/components/duel/DuelTurn'
import { useDuelMatch } from '@/hooks/useDuelMatch'

/** DuelPanel with the match its app shell owns. */
export function PanelWithMatch(): ReactElement {
  return <DuelPanel match={useDuelMatch()} />
}

type TurnWithMatchProps = Pick<DuelTurnProps, 'player' | 'mode' | 'target' | 'onSubmit'> &
  Partial<Pick<DuelTurnProps, 'tapTempo' | 'useTempoPlaybackImpl'>>

/** DuelTurn with its progress (taps, guess, listens) held by a real match. */
export function TurnWithMatch(props: TurnWithMatchProps): ReactElement {
  const { state, tapTempo, setGuess, spendListen } = useDuelMatch()
  return (
    <DuelTurn
      tapTempo={tapTempo}
      guess={state.guess}
      listensLeft={state.listensLeft}
      onGuess={setGuess}
      onListen={spendListen}
      {...props}
    />
  )
}
