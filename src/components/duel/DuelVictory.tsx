'use client'

import type { ReactElement } from 'react'
import type { RoundResult } from '@/lib/duel/types'
import { ACCENT_TEXT } from '@/lib/accent-text'
import { ScreenButton } from './ScreenButton'

export interface DuelVictoryProps {
  readonly winner: string
  readonly rounds: number
  readonly result: RoundResult
  readonly onRematch: () => void
  readonly onExit: () => void
}

export function DuelVictory({
  winner,
  rounds,
  result,
  onRematch,
  onExit,
}: DuelVictoryProps): ReactElement {
  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
      <h1
        tabIndex={-1}
        className="font-mono text-xs tracking-widest uppercase text-muted-foreground"
      >
        Match over
      </h1>
      <p className={`text-4xl font-bold tracking-tight ${ACCENT_TEXT}`}>{winner} wins</p>
      <p className="text-sm text-muted-foreground">
        {rounds} {rounds === 1 ? 'round' : 'rounds'} played
      </p>

      <div className="flex w-full flex-col items-center gap-2">
        <p className="font-mono text-xs tracking-widest uppercase text-muted-foreground">
          Final round · Target {result.target}
        </p>
        <div className="flex w-full justify-between font-mono text-sm tabular-nums">
          <span>
            P1 {result.p1Answer} · off {result.p1Distance}
          </span>
          <span>
            P2 {result.p2Answer} · off {result.p2Distance}
          </span>
        </div>
        <p className="font-mono text-sm tabular-nums text-muted-foreground">
          {result.gap} gap × {result.multiplier} = {result.damage} damage
        </p>
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        <ScreenButton
          size="lg"
          onClick={onRematch}
          className="w-28 rounded-full font-mono text-xs tracking-widest uppercase"
        >
          Rematch
        </ScreenButton>
        <ScreenButton
          variant="outline"
          size="lg"
          onClick={onExit}
          className="w-28 rounded-full font-mono text-xs tracking-widest uppercase"
        >
          Exit
        </ScreenButton>
      </div>
    </div>
  )
}
