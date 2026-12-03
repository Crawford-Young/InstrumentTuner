'use client'

import { ACCENT_TEXT } from '@/lib/accent-text'

export interface MultiplierBadgeProps {
  readonly multiplier: number
}

export function MultiplierBadge({ multiplier }: MultiplierBadgeProps) {
  const active = multiplier > 1
  return (
    <span
      className={`font-mono text-sm font-semibold tabular-nums ${
        active ? ACCENT_TEXT : 'text-muted-foreground'
      }`}
    >
      ×{multiplier}
    </span>
  )
}
