'use client'

import { useMemo, useRef } from 'react'
import { SAMPLE_RATE } from '@/hooks/useAudioAnalyzer'
import { findClosestNote, centDeviation, detectPitchYIN } from '@/lib/pitch'

// The reading is the middle one of these, so a new note shows once it has the majority (four
// frames, about 70 ms) and a stray wrong octave never does.
const HISTORY_SIZE = 7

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

export function usePitchDetector(timeDomainData: Float32Array | null): PitchDetectorResult {
  const historyRef = useRef<(number | null)[]>([])

  return useMemo(() => {
    const empty: PitchDetectorResult = {
      detectedFreq: null,
      closestNote: null,
      closestPitch: null,
      centsDeviation: () => null,
    }

    if (!timeDomainData) {
      historyRef.current = []
      return empty
    }

    const history = historyRef.current
    history.push(detectPitchYIN(timeDomainData, SAMPLE_RATE))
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
  }, [timeDomainData])
}
