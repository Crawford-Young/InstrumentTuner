// src/hooks/useTapTempo.ts
'use client'

import { useCallback, useRef, useState } from 'react'
import { addTap, averageBpmFromTaps, type TapEvent } from '@/lib/tempo'

export interface UseTapTempoOptions {
  readonly requiredTaps: number
  readonly onComplete: (bpm: number) => void
}

export interface TapTempo {
  /** Taps in the current run; a tap after a pause starts a new one. */
  readonly tapCount: number
  readonly tap: (event: TapEvent) => void
  readonly reset: () => void
}

export function useTapTempo({ requiredTaps, onComplete }: UseTapTempoOptions): TapTempo {
  const [tapCount, setTapCount] = useState(0)
  const timestampsRef = useRef<readonly number[]>([])

  const tap = useCallback(
    (event: TapEvent) => {
      timestampsRef.current = addTap(timestampsRef.current, event.timeStamp)
      const count = timestampsRef.current.length
      setTapCount(count)
      if (count >= requiredTaps) {
        const bpm = averageBpmFromTaps(timestampsRef.current)
        if (bpm !== null) onComplete(bpm)
      }
    },
    [requiredTaps, onComplete],
  )

  const reset = useCallback(() => {
    timestampsRef.current = []
    setTapCount(0)
  }, [])

  return { tapCount, tap, reset }
}
