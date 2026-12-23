import type { ReactElement } from 'react'
import { act, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, vi } from 'vitest'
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

/** Longer than a new screen ignores presses for. */
const LOOK_MS = 700

/** For a test file that plays Duel: a clock that only moves when told to, and no match left over. */
export function setUpDuel(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance'] })
  })
  afterEach(() => {
    vi.useRealTimers()
    const { result } = renderHook(() => useDuelMatch())
    act(() => result.current.resetToSetup())
  })
}

/** Players look at a new screen before they press anything on it. */
export function look(): void {
  vi.advanceTimersByTime(LOOK_MS)
}

export async function press(name: RegExp, user = userEvent.setup()): Promise<void> {
  look()
  await user.click(screen.getByRole('button', { name }))
}
