'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { closeAfterClicks, resumeContext, scheduleClick, type ClickHandle } from '@/lib/audio/click'
import { averageBpmFromTaps, secondsPerBeat, type TapEvent } from '@/lib/tempo'

const MS_PER_SEC = 1000
const LOOKAHEAD_MS = 25
const SCHEDULE_AHEAD_SEC = 0.1
// Browsers hold a hidden page's timers to about one per second, so its queue has to outlast that.
// Not used while visible: rebuilding a queue this long on every slider step breaks up the sound.
const HIDDEN_SCHEDULE_AHEAD_SEC = 2
// A beat this late still sounds on time; a later one is skipped.
const MAX_LATENESS_SEC = 0.02
const MAX_TAP_COUNT = 5
// Two beats at the slowest tempo: a longer gap between taps is a pause.
const TAP_PAUSE_MS = 3000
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

interface PastOrQueuedBeat extends Beat {
  /** Missing if the beat was skipped. */
  readonly click?: ClickHandle
  readonly visualTimeout?: ReturnType<typeof setTimeout>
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
  // The last beat that sounded or was skipped, if any, then the ones still to sound.
  const beatsRef = useRef<PastOrQueuedBeat[]>([])
  const nextBeatRef = useRef<Beat>({ time: 0, index: 0 })
  const bpmRef = useRef(DEFAULT_BPM)
  const beatsPerMeasureRef = useRef(DEFAULT_BEATS)
  const tapsRef = useRef<readonly number[]>([])

  const addNextBeat = useCallback((sound: Omit<PastOrQueuedBeat, keyof Beat> = {}) => {
    const { time, index } = nextBeatRef.current
    beatsRef.current.push({ time, index, ...sound })
    nextBeatRef.current = {
      time: time + secondsPerBeat(bpmRef.current),
      index: (index + 1) % beatsPerMeasureRef.current,
    }
  }, [])

  /** Beats missed while the page was frozen or throttled would otherwise all sound at once. */
  const skipMissedBeats = useCallback(
    (now: number) => {
      while (nextBeatRef.current.time < now - MAX_LATENESS_SEC) addNextBeat()
    },
    [addNextBeat],
  )

  const scheduleBeats = useCallback(
    function scheduleBeats(ctx: AudioContext) {
      resumeContext(ctx)

      const now = ctx.currentTime
      skipMissedBeats(now)
      const beats = beatsRef.current
      // Only the last beat heard or skipped is kept; -1, for none, removes nothing. After a freeze
      // the lights of the others can still be waiting.
      const lastPast = beats.findLastIndex(({ click }) => !click?.isPending())
      beats.splice(0, lastPast).forEach(({ visualTimeout }) => clearTimeout(visualTimeout))

      const ahead = document.hidden ? HIDDEN_SCHEDULE_AHEAD_SEC : SCHEDULE_AHEAD_SEC
      while (nextBeatRef.current.time < now + ahead) {
        const { time, index } = nextBeatRef.current
        addNextBeat({
          click: scheduleClick(ctx, time, index === 0),
          visualTimeout: setTimeout(() => setCurrentBeat(index), (time - now) * MS_PER_SEC),
        })
      }

      schedulerRef.current = setTimeout(scheduleBeats, LOOKAHEAD_MS, ctx)
    },
    [addNextBeat, skipMissedBeats],
  )

  /** Cancel the beats that have not sounded, so the first of them is the next beat again. */
  const unschedule = useCallback(() => {
    if (schedulerRef.current !== null) clearTimeout(schedulerRef.current)
    schedulerRef.current = null

    const beats = beatsRef.current
    for (let beat = beats.at(-1); beat?.click?.cancel(); beat = beats.at(-1)) {
      clearTimeout(beat.visualTimeout)
      nextBeatRef.current = beat
      beats.pop()
    }
  }, [])

  /**
   * Make a change that applies from the next beat. `change` gets the last beat, heard or skipped,
   * if there is one since Start, and returns what is different about the next.
   */
  const changeNextBeat = useCallback(
    (change: (now: number, last?: PastOrQueuedBeat) => Partial<Beat>) => {
      const ctx = contextRef.current
      if (!ctx || schedulerRef.current === null) {
        change(0)
        return
      }
      const now = ctx.currentTime
      unschedule()
      // Before the change, so that they are counted at the old tempo.
      skipMissedBeats(now)
      nextBeatRef.current = { ...nextBeatRef.current, ...change(now, beatsRef.current.at(-1)) }
      scheduleBeats(ctx)
    },
    [scheduleBeats, skipMissedBeats, unschedule],
  )

  useEffect(() => {
    // Hiding: the next tick may already be a second away, so fill the queue now. Coming back: the
    // audio may have been interrupted, so time the lights again.
    const requeue = (): void => changeNextBeat(() => ({}))
    document.addEventListener('visibilitychange', requeue)
    return () => document.removeEventListener('visibilitychange', requeue)
  }, [changeNextBeat])

  const stop = useCallback(() => {
    unschedule()
    beatsRef.current.forEach((beat) => clearTimeout(beat.visualTimeout))
    beatsRef.current = []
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
      setBpmState(newBpm)
      // The new tempo counts from the last beat; if its next beat is already due, play it now.
      changeNextBeat((now, last) => {
        bpmRef.current = newBpm
        return last ? { time: Math.max(last.time + secondsPerBeat(newBpm), now) } : {}
      })
    },
    [changeNextBeat],
  )

  const setBeatsPerMeasure = useCallback(
    (n: number) => {
      beatsPerMeasureRef.current = n
      setBeatsPerMeasureState(n)
      // The next beat starts the new measure, unless a downbeat has just sounded: that one did.
      changeNextBeat((_now, last) => ({ index: last?.click && last.index === 0 ? 1 : 0 }))
    },
    [changeNextBeat],
  )

  const tapTempo = useCallback(
    (event: TapEvent) => {
      const taps = tapsRef.current
      const tappedSoFar = averageBpmFromTaps(taps)
      const missedBeatMs =
        tappedSoFar === null
          ? TAP_PAUSE_MS
          : MISSED_BEAT_RATIO * secondsPerBeat(tappedSoFar) * MS_PER_SEC
      const gapMs = event.timeStamp - (taps.at(-1) ?? event.timeStamp)
      const isNewRun = gapMs > Math.min(missedBeatMs, TAP_PAUSE_MS)
      tapsRef.current = [...(isNewRun ? [] : taps), event.timeStamp].slice(-MAX_TAP_COUNT)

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
