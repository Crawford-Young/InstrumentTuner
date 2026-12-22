'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { closeAfterClicks, resumeContext, scheduleClick, type ClickHandle } from '@/lib/audio/click'
import {
  addTap,
  averageBpmFromTaps,
  secondsPerBeat,
  TAP_PAUSE_MS,
  type TapEvent,
} from '@/lib/tempo'

const MS_PER_SEC = 1000
const LOOKAHEAD_MS = 25
const SCHEDULE_AHEAD_SEC = 0.1
// Browsers hold a hidden page's timers to about one per second, so its queue has to outlast that.
// Not used while visible: rebuilding a queue this long on every slider step breaks up the sound.
const HIDDEN_SCHEDULE_AHEAD_SEC = 2
// A beat this late still sounds on time; a later one is skipped.
const MAX_LATENESS_SEC = 0.02
const MAX_TAP_COUNT = 5
// A gap this many beats long means a missed beat, so the taps before it no longer count.
const MISSED_BEAT_RATIO = 1.75
const MIN_BPM = 40
const MAX_BPM = 240
const DEFAULT_BPM = 120
const DEFAULT_BEATS = 4

interface Beat {
  /** On the AudioContext clock, in seconds. */
  readonly time: number
  /** Position in the measure; 0 is the accented downbeat. */
  readonly index: number
}

interface ScheduledBeat extends Beat {
  readonly click: ClickHandle
  readonly visualTimeout: ReturnType<typeof setTimeout>
}

export interface MetronomeState {
  readonly isPlaying: boolean
  readonly bpm: number
  readonly beatsPerMeasure: number
  readonly currentBeat: number
  readonly setBpm: (bpm: number) => void
  readonly setBeatsPerMeasure: (n: number) => void
  readonly start: () => void
  readonly stop: () => void
  readonly tapTempo: (event: TapEvent) => void
}

export function useMetronome(): MetronomeState {
  const [isPlaying, setIsPlaying] = useState(false)
  const [bpm, setBpmState] = useState(DEFAULT_BPM)
  const [beatsPerMeasure, setBeatsPerMeasureState] = useState(DEFAULT_BEATS)
  const [currentBeat, setCurrentBeat] = useState(0)

  const contextRef = useRef<AudioContext | null>(null)
  const schedulerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The last beat that sounded, if any, then the ones still to sound.
  const scheduledRef = useRef<ScheduledBeat[]>([])
  const nextBeatRef = useRef<Beat>({ time: 0, index: 0 })
  const bpmRef = useRef(DEFAULT_BPM)
  const beatsPerMeasureRef = useRef(DEFAULT_BEATS)
  const tapsRef = useRef<readonly number[]>([])

  const scheduleBeats = useCallback(function scheduleBeats(ctx: AudioContext) {
    resumeContext(ctx)

    const scheduled = scheduledRef.current
    while (scheduled.length > 1 && !scheduled[1].click.isPending()) scheduled.shift()

    const now = ctx.currentTime
    const advance = (): void => {
      const { time, index } = nextBeatRef.current
      nextBeatRef.current = {
        time: time + secondsPerBeat(bpmRef.current),
        index: (index + 1) % beatsPerMeasureRef.current,
      }
    }
    // Beats missed while the page was frozen or throttled would otherwise all sound at once.
    while (nextBeatRef.current.time < now - MAX_LATENESS_SEC) advance()
    const ahead = document.hidden ? HIDDEN_SCHEDULE_AHEAD_SEC : SCHEDULE_AHEAD_SEC
    while (nextBeatRef.current.time < now + ahead) {
      const { time, index } = nextBeatRef.current
      scheduled.push({
        time,
        index,
        click: scheduleClick(ctx, time, index === 0),
        visualTimeout: setTimeout(() => setCurrentBeat(index), (time - now) * MS_PER_SEC),
      })
      advance()
    }

    schedulerRef.current = setTimeout(scheduleBeats, LOOKAHEAD_MS, ctx)
  }, [])

  /** Cancel the beats that have not sounded, so the first of them is the next beat again. */
  const unschedule = useCallback(() => {
    if (schedulerRef.current !== null) clearTimeout(schedulerRef.current)
    schedulerRef.current = null

    const scheduled = scheduledRef.current
    for (let beat = scheduled.at(-1); beat?.click.cancel(); beat = scheduled.at(-1)) {
      clearTimeout(beat.visualTimeout)
      nextBeatRef.current = beat
      scheduled.pop()
    }
  }, [])

  /** While playing, replace the next beat with what `revise` makes of it. */
  const reviseNextBeat = useCallback(
    (revise: (next: Beat, now: number) => Beat) => {
      const ctx = contextRef.current
      if (!ctx || schedulerRef.current === null) return
      unschedule()
      nextBeatRef.current = revise(nextBeatRef.current, ctx.currentTime)
      scheduleBeats(ctx)
    },
    [scheduleBeats, unschedule],
  )

  useEffect(() => {
    // The next tick may already be a second away, so fill the queue now.
    const fillQueue = (): void => {
      if (document.hidden) reviseNextBeat((next) => next)
    }
    document.addEventListener('visibilitychange', fillQueue)
    return () => document.removeEventListener('visibilitychange', fillQueue)
  }, [reviseNextBeat])

  const stop = useCallback(() => {
    unschedule()
    scheduledRef.current.forEach((beat) => clearTimeout(beat.visualTimeout))
    scheduledRef.current = []
    setIsPlaying(false)
    setCurrentBeat(0)
  }, [unschedule])

  const start = useCallback(() => {
    stop()
    if (!contextRef.current) contextRef.current = new AudioContext()
    const ctx = contextRef.current
    nextBeatRef.current = { time: ctx.currentTime, index: 0 }
    setIsPlaying(true)
    scheduleBeats(ctx)
  }, [scheduleBeats, stop])

  useEffect(
    () => () => {
      stop()
      if (!contextRef.current) return
      closeAfterClicks(contextRef.current)
      // Effects can re-run on a kept component (Fast Refresh, <Activity>), and a closed context
      // cannot be restarted.
      contextRef.current = null
    },
    [stop],
  )

  const setBpm = useCallback(
    (value: number) => {
      const newBpm = Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(value)))
      bpmRef.current = newBpm
      setBpmState(newBpm)
      // The new tempo counts from the last beat heard; if its next beat is already due, play it now.
      reviseNextBeat((next, now) => {
        const last = scheduledRef.current.at(-1)
        if (!last) return next
        return { ...next, time: Math.max(last.time + secondsPerBeat(newBpm), now) }
      })
    },
    [reviseNextBeat],
  )

  const setBeatsPerMeasure = useCallback(
    (n: number) => {
      beatsPerMeasureRef.current = n
      setBeatsPerMeasureState(n)
      // The next beat starts the new measure, unless a downbeat has just sounded: that one did.
      reviseNextBeat((next) => ({ ...next, index: next.index === 1 ? 1 : 0 }))
    },
    [reviseNextBeat],
  )

  const tapTempo = useCallback(
    (event: TapEvent) => {
      const tappedSoFar = averageBpmFromTaps(tapsRef.current)
      const maxGapMs =
        tappedSoFar === null
          ? TAP_PAUSE_MS
          : MISSED_BEAT_RATIO * secondsPerBeat(tappedSoFar) * MS_PER_SEC
      tapsRef.current = addTap(tapsRef.current, event.timeStamp, maxGapMs).slice(-MAX_TAP_COUNT)

      const tapped = averageBpmFromTaps(tapsRef.current)
      if (tapped !== null) setBpm(tapped)
    },
    [setBpm],
  )

  return {
    isPlaying,
    bpm,
    beatsPerMeasure,
    currentBeat,
    setBpm,
    setBeatsPerMeasure,
    start,
    stop,
    tapTempo,
  }
}
