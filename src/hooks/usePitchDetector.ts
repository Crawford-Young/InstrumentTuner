'use client'

import { useMemo, useRef } from 'react'
import { NEW_NOTE, followOctave, holdNote, restartNote, type OctaveState } from '@/lib/octave'
import { findClosestNote, centDeviation, readPitch } from '@/lib/pitch'

const SAMPLE_RATE = 44100
const HISTORY_SIZE = 7
const JUMP_RESET_CENTS = 800 // ~8 semitones — new note, not tuning error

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

export function usePitchDetector(
  timeDomainData: Float32Array | null,
  sampledAt: DOMHighResTimeStamp,
): PitchDetectorResult {
  const historyRef = useRef<(number | null)[]>([])
  const prevValidFreqRef = useRef<number | null>(null)
  const octaveRef = useRef<OctaveState>(NEW_NOTE)

  return useMemo(() => {
    const empty: PitchDetectorResult = {
      detectedFreq: null,
      closestNote: null,
      closestPitch: null,
      centsDeviation: () => null,
    }

    if (!timeDomainData) {
      historyRef.current = []
      prevValidFreqRef.current = null
      octaveRef.current = { ...NEW_NOTE, settled: octaveRef.current.settled }
      return empty
    }

    const { freq: rawFreq, dips } = readPitch(timeDomainData, SAMPLE_RATE, prevValidFreqRef.current)
    const history = historyRef.current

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
    if (valid.length === 0) {
      octaveRef.current = restartNote(octaveRef.current, sampledAt)
      return empty
    }

    const smoothedFreq = getMedian(valid)
    prevValidFreqRef.current = smoothedFreq
    // Only what is shown is raised. Feeding it back would let one wrong raise hold itself.
    const octave =
      rawFreq === null
        ? holdNote(octaveRef.current, sampledAt)
        : followOctave(octaveRef.current, smoothedFreq, dips, SAMPLE_RATE, sampledAt)
    octaveRef.current = octave
    const detectedFreq = smoothedFreq * octave.divisor
    const { note, closestPitch } = findClosestNote(detectedFreq)

    return {
      detectedFreq,
      closestNote: note,
      closestPitch,
      centsDeviation: (targetFreq: number) => centDeviation(detectedFreq, targetFreq),
    }
  }, [timeDomainData, sampledAt])
}
