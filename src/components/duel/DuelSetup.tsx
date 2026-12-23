'use client'

import { useState, type ReactElement } from 'react'
import { Button } from '@/lib/ui'
import type { DuelMode } from '@/lib/duel/types'
import { ScreenButton } from './ScreenButton'

export interface DuelSetupProps {
  readonly onStart: (mode: DuelMode) => void
}

const MODES: ReadonlyArray<{ id: DuelMode; label: string; hint: string }> = [
  { id: 'tap', label: 'Tap the BPM', hint: 'A number appears — tap that tempo.' },
  { id: 'guess', label: 'Guess the BPM', hint: 'Hear a tempo — guess the number.' },
]

export function DuelSetup({ onStart }: DuelSetupProps): ReactElement {
  const [mode, setMode] = useState<DuelMode>('tap')
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-2xl border border-border bg-surface p-6 px-[min(1.5rem,8vw)] shadow-sm">
      <div className="flex flex-col items-center gap-1">
        <h1 tabIndex={-1} className="text-xl font-semibold tracking-tight text-foreground">
          Duel
        </h1>
        <p className="font-mono text-[10px] tracking-[0.25em] uppercase text-muted-foreground">
          Local · First to 0 HP
        </p>
      </div>

      <div role="group" aria-label="Game mode" className="flex w-full flex-col gap-3">
        {MODES.map((m) => {
          const isSelected = mode === m.id
          return (
            <Button
              key={m.id}
              variant="outline"
              aria-pressed={isSelected}
              onClick={() => setMode(m.id)}
              className={`flex h-auto min-h-11 flex-col items-start gap-1 px-4 py-3 text-left whitespace-normal ${
                isSelected
                  ? 'border-2 border-accent bg-accent-subtle text-foreground hover:bg-accent-subtle'
                  : 'border border-border bg-background/40 text-foreground hover:bg-surface-raised'
              }`}
            >
              <span className="text-sm font-semibold">{m.label}</span>
              <span
                className={`text-xs font-normal ${
                  isSelected ? 'text-accent-subtle-foreground' : 'text-muted-foreground'
                }`}
              >
                {m.hint}
              </span>
            </Button>
          )
        })}
      </div>

      <ScreenButton
        size="lg"
        onClick={() => onStart(mode)}
        className="min-h-11 w-40 max-w-full rounded-full font-mono text-xs tracking-widest"
      >
        Start match
      </ScreenButton>
    </div>
  )
}
