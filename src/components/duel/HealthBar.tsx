'use client'

import type { ReactElement } from 'react'
import { Progress } from '@/lib/ui'

export interface HealthBarProps {
  readonly label: string
  readonly hp: number
  readonly maxHp: number
}

export function HealthBar({ label, hp, maxHp }: HealthBarProps): ReactElement {
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex items-baseline justify-between font-mono text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{label}</span>
        <span className="tabular-nums">{hp}</span>
      </div>
      <Progress
        aria-label={`${label} health`}
        value={hp}
        max={maxHp}
        getValueLabel={(value, max) => `${value} of ${max}`}
        className="h-5 bg-surface-raised ring-1 ring-border/60"
      />
    </div>
  )
}
