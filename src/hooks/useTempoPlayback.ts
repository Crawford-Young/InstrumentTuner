// src/hooks/useTempoPlayback.ts
'use client'

import { useCallback, useEffect, useRef } from 'react'
import { closeAfterClicks, scheduleClick, type ClickHandle } from '@/lib/audio/click'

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
      // A closed context cannot be restarted; StrictMode remounts with these same refs.
      contextRef.current = null
    },
    [silence],
  )

  const play = useCallback(
    (bpm: number, beats: number) => {
      if (!contextRef.current) contextRef.current = new AudioContext()
      const ctx = contextRef.current
      if (ctx.state === 'suspended') ctx.resume()

      silence()
      const interval = 60 / bpm
      for (let i = 0; i < beats; i++) {
        clicksRef.current.push(scheduleClick(ctx, ctx.currentTime + i * interval, i === 0))
      }
    },
    [silence],
  )

  return { play }
}
