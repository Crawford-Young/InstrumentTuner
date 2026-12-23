'use client'

import { useMemo, useRef } from 'react'
import { findClosestNote, centDeviation, detectPitchYIN, type PitchMemory } from '@/lib/pitch'

// Counted in buffers, which useAudioAnalyzer delivers 25-30 times a second. A median of 3
// drops a single bad reading, and settles and clears as fast as 7 did at 60 a second.
const HISTORY_SIZE = 3
const JUMP_RESET_CENTS = 800 // ~8 semitones — new note, not tuning error

/** What one buffer leaves for the next. */
interface Track {
  readonly history: (number | null)[]
  readonly memory: PitchMemory
}

export interface PitchDetectorResult {
  readonly detectedFreq: number | null
  readonly closestNote: string | null
  readonly closestPitch: number | null
  readonly centsDeviation: (targetFreq: number) => number | null
}

function getMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

function startTrack(): Track {
  return { history: [], memory: { current: null, before: null } }
}

export function usePitchDetector(
  timeDomainData: Float32Array | null,
  sampleRate: number | null,
): PitchDetectorResult {
  const trackRef = useRef<Track>(startTrack())

  return useMemo(() => {
    const empty: PitchDetectorResult = {
      detectedFreq: null,
      closestNote: null,
      closestPitch: null,
      centsDeviation: () => null,
    }

    if (!timeDomainData || sampleRate === null) {
      trackRef.current = startTrack()
      return empty
    }

    const { history, memory } = trackRef.current
    const rawFreq = detectPitchYIN(timeDomainData, sampleRate, memory)

    if (rawFreq !== null) {
      const validHistory = history.filter((f): f is number => f !== null)
      if (validHistory.length > 0) {
        const jumpCents = Math.abs(1200 * Math.log2(rawFreq / getMedian(validHistory)))
        if (jumpCents > JUMP_RESET_CENTS) history.length = 0
      }
    }

    history.push(rawFreq)
    if (history.length > HISTORY_SIZE) history.shift()

    const valid = history.filter((f): f is number => f !== null)
    if (valid.length === 0) return empty

    const smoothedFreq = getMedian(valid)
    const { note, closestPitch } = findClosestNote(smoothedFreq)

    return {
      detectedFreq: smoothedFreq,
      closestNote: note,
      closestPitch,
      centsDeviation: (targetFreq: number) => centDeviation(smoothedFreq, targetFreq),
    }
  }, [timeDomainData, sampleRate])
}
