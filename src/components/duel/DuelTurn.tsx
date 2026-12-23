'use client'

import { useState, type ReactElement } from 'react'
import { Button } from '@/lib/ui'
import { useTapTempo, type TapTempo, type UseTapTempoOptions } from '@/hooks/useTapTempo'
import { useTempoPlayback, type TempoPlayback } from '@/hooks/useTempoPlayback'
import {
  LISTENS_PER_TURN,
  MAX_TARGET_BPM,
  MIN_TARGET_BPM,
  REQUIRED_TAPS,
  type DuelMode,
} from '@/lib/duel/types'
import { ScreenButton } from './ScreenButton'
import { useScreenFocus } from './useScreenFocus'

const PLAYBACK_BEATS = 8

export interface DuelTurnProps {
  readonly player: string
  readonly mode: DuelMode
  readonly target: number
  readonly guess: number
  readonly listensLeft: number
  readonly onGuess: (guess: number) => void
  readonly onListen: () => void
  readonly onSubmit: (answer: number) => void
  readonly useTapTempoImpl?: (opts: UseTapTempoOptions) => TapTempo
  readonly useTempoPlaybackImpl?: () => TempoPlayback
}

export function DuelTurn({
  player,
  mode,
  target,
  guess,
  listensLeft,
  onGuess,
  onListen,
  onSubmit,
  useTapTempoImpl = useTapTempo,
  useTempoPlaybackImpl = useTempoPlayback,
}: DuelTurnProps): ReactElement {
  // Both kept here so that leaving the tab puts the turn back behind the privacy gate with no
  // taps: a gap spent on another tab would be averaged into the tempo.
  const [revealed, setRevealed] = useState(false)
  const tapTempo = useTapTempoImpl({ requiredTaps: REQUIRED_TAPS, onComplete: onSubmit })
  const playback = useTempoPlaybackImpl()
  const screenRef = useScreenFocus(revealed)

  if (!revealed) {
    return (
      // The key gives the challenge a heading of its own: focusing one that has focus is silent.
      <div
        key="privacy-gate"
        ref={screenRef}
        className="flex w-full max-w-sm flex-col items-center gap-6 text-center"
      >
        <h1 tabIndex={-1} className="text-lg font-semibold text-foreground">
          {player}&apos;s turn
        </h1>
        <p className="text-sm text-muted-foreground">
          Other player, look away. Press Ready when {player} is set.
        </p>
        <ScreenButton
          size="lg"
          onClick={() => setRevealed(true)}
          className="w-40 max-w-full rounded-full font-mono text-xs tracking-widest uppercase"
        >
          Ready
        </ScreenButton>
      </div>
    )
  }

  if (mode === 'tap') {
    return (
      <div ref={screenRef} className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
        <h1
          tabIndex={-1}
          className="font-mono text-xs tracking-widest uppercase text-muted-foreground"
        >
          Tap this tempo
        </h1>
        <p className="font-mono text-[min(4.5rem,30vw)] leading-none font-bold tabular-nums tracking-tight text-foreground">
          {target}
        </p>
        <p className="font-mono text-xs text-muted-foreground">
          {tapTempo.tapCount}/{REQUIRED_TAPS} taps
        </p>
        {/* Not a ScreenButton: a tap of the tempo counts however soon it comes. */}
        <Button
          size="lg"
          onClick={tapTempo.tap}
          className="h-28 w-28 rounded-full font-mono text-sm tracking-widest uppercase"
        >
          Tap
        </Button>
      </div>
    )
  }

  // guess mode
  return (
    <div ref={screenRef} className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
      <h1
        tabIndex={-1}
        className="font-mono text-xs tracking-widest uppercase text-muted-foreground"
      >
        Guess the tempo
      </h1>
      <ScreenButton
        size="lg"
        disabled={listensLeft <= 0}
        onClick={() => {
          playback.play(target, PLAYBACK_BEATS)
          onListen()
        }}
        className="w-40 max-w-full rounded-full font-mono text-xs tracking-widest uppercase"
      >
        Listen{listensLeft < LISTENS_PER_TURN ? ` (${listensLeft} left)` : ''}
      </ScreenButton>

      <div className="w-full">
        <p className="mb-2 font-mono text-4xl font-bold tabular-nums text-foreground">{guess}</p>
        <input
          type="range"
          min={MIN_TARGET_BPM}
          max={MAX_TARGET_BPM}
          value={guess}
          onChange={(e) => onGuess(Number(e.target.value))}
          aria-label="Your guess"
          className="min-h-11 w-full cursor-pointer accent-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <ScreenButton
        size="lg"
        onClick={() => onSubmit(guess)}
        className="w-40 max-w-full rounded-full font-mono text-xs tracking-widest uppercase"
      >
        Submit
      </ScreenButton>
    </div>
  )
}
