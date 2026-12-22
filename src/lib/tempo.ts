const SEC_PER_MIN = 60
const MS_PER_MIN = 60_000

/** What a tap needs from its event. Its time is on a clock that system clock changes don't move. */
export interface TapEvent {
  readonly timeStamp: number
}

export function secondsPerBeat(bpm: number): number {
  return SEC_PER_MIN / bpm
}

/**
 * Average BPM from a list of tap timestamps (ms). Returns null if fewer than
 * two taps (no interval to measure).
 */
export function averageBpmFromTaps(timestamps: readonly number[]): number | null {
  if (timestamps.length < 2) return null
  const intervals: number[] = []
  for (let i = 1; i < timestamps.length; i++) {
    intervals.push(timestamps[i] - timestamps[i - 1])
  }
  const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length
  return Math.round(MS_PER_MIN / avg)
}
