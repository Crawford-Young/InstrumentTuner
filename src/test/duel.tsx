import type { ReactElement } from 'react'
import { DuelPanel } from '@/components/duel/DuelPanel'
import { DuelTurn, type DuelTurnProps } from '@/components/duel/DuelTurn'
import { useDuelMatch } from '@/hooks/useDuelMatch'

/** DuelPanel with the match its app shell owns. */
export function PanelWithMatch(): ReactElement {
  return <DuelPanel match={useDuelMatch()} onListen={() => {}} />
}

type TurnWithMatchProps = Pick<DuelTurnProps, 'player' | 'mode' | 'target' | 'onSubmit'> &
  Partial<Pick<DuelTurnProps, 'useTapTempoImpl' | 'useTempoPlaybackImpl'>>

/** DuelTurn with its progress (guess, listens) held by a real match. */
export function TurnWithMatch(props: TurnWithMatchProps): ReactElement {
  const { state, setGuess, spendListen } = useDuelMatch()
  return (
    <DuelTurn
      guess={state.guess}
      listensLeft={state.listensLeft}
      onGuess={setGuess}
      onListen={spendListen}
      {...props}
    />
  )
}
