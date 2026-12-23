// src/hooks/useTempoPlayback.ts
'use client'

import { useCallback, useEffect, useRef } from 'react'
import { closeAfterClicks, resumeContext, scheduleClick, type ClickHandle } from '@/lib/audio/click'
import { secondsPerBeat } from '@/lib/tempo'

export interface TempoPlayback {
  /** Play `beats` clicks at `bpm`, first beat accented. */
  readonly play: (bpm: number, beats: number) => void
}

export function useTempoPlayback(): TempoPlayback {
  const contextRef = useRef<AudioContext | null>(null)
  const clicksRef = useRef<ClickHandle[]>([])

  const silence = useCallback(() => {
    clicksRef.current.forEach((click) => click.cancel())
    clicksRef.current = []
  }, [])

  useEffect(
    () => () => {
      silence()
      if (!contextRef.current) return
      closeAfterClicks(contextRef.current)
      // Effects can re-run on a kept component (Fast Refresh, <Activity>), and a closed context
      // cannot be restarted.
      contextRef.current = null
    },
    [silence],
  )

  const play = useCallback(
    (bpm: number, beats: number) => {
      if (!contextRef.current) contextRef.current = new AudioContext()
      const ctx = contextRef.current
      resumeContext(ctx)

      silence()
      const firstBeat = ctx.currentTime
      for (let i = 0; i < beats; i++) {
        const time = firstBeat + i * secondsPerBeat(bpm)
        clicksRef.current.push(scheduleClick(ctx, time, i === 0))
      }
    },
    [silence],
  )

  return { play }
}
