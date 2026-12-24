'use client'

import type { ReactElement } from 'react'
import type { RoundResult } from '@/lib/duel/types'
import { ACCENT_TEXT } from '@/lib/accent-text'
import { ScreenButton } from './ScreenButton'

export interface DuelRevealProps {
  readonly result: RoundResult
  readonly onNext: () => void
}

export function DuelReveal({ result, onNext }: DuelRevealProps): ReactElement {
  const winnerLabel = result.winner === null ? null : result.winner === 0 ? 'P1' : 'P2'
  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-5 text-center">
      {/* No visible title on this screen; the heading names it for screen readers. */}
      <h1 tabIndex={-1} className="sr-only">
        Round result
      </h1>
      <p className="font-mono text-xs tracking-widest uppercase text-muted-foreground">
        Target <span>{result.target}</span>
      </p>

      <div className="flex w-full justify-between font-mono text-sm tabular-nums">
        <span>
          P1 {result.p1Answer} · off {result.p1Distance}
        </span>
        <span>
          P2 {result.p2Answer} · off {result.p2Distance}
        </span>
      </div>

      {winnerLabel ? (
        <div className="flex flex-col items-center gap-1">
          <p className={`text-lg font-semibold ${ACCENT_TEXT}`}>{winnerLabel} wins</p>
          <p className="font-mono text-sm tabular-nums text-muted-foreground">
            {result.gap} gap × {result.multiplier} = {result.damage} damage
          </p>
        </div>
      ) : (
        <p className="text-lg font-semibold text-muted-foreground">Tie — no damage</p>
      )}

      <ScreenButton
        size="lg"
        onClick={onNext}
        className="min-h-11 w-40 max-w-full rounded-full font-mono text-xs tracking-widest"
      >
        Next round
      </ScreenButton>
    </div>
  )
}
