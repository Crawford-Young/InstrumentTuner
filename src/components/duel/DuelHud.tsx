'use client'

import type { ReactElement } from 'react'
import { HealthBar } from './HealthBar'
import { MultiplierBadge } from './MultiplierBadge'
import type { DuelPlayer, PlayerIndex } from '@/lib/duel/types'

export interface DuelHudProps {
  readonly players: readonly [DuelPlayer, DuelPlayer]
  readonly activePlayer: PlayerIndex | null
  readonly startingHp: number
}

const LABELS = ['P1', 'P2'] as const

export function DuelHud({ players, activePlayer, startingHp }: DuelHudProps): ReactElement {
  return (
    <div className="grid w-full grid-cols-2 gap-3 [@media(max-width:13em)]:grid-cols-1">
      {players.map((player, i) => {
        const isActive = activePlayer === i
        return (
          <div
            key={LABELS[i]}
            data-testid={`hud-player-${i}`}
            data-active={isActive}
            className={`flex items-center gap-2 rounded-xl bg-surface p-3 transition-all motion-reduce:transition-none sm:gap-3 ${
              isActive ? 'ring-2 ring-accent' : 'ring-1 ring-border/60'
            }`}
          >
            <HealthBar label={LABELS[i]} hp={player.hp} maxHp={startingHp} />
            <MultiplierBadge multiplier={player.multiplier} />
          </div>
        )
      })}
    </div>
  )
}
