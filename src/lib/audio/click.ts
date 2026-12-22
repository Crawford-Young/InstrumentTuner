const CLICK_DURATION_SEC = 0.05
const MS_PER_SEC = 1000

export interface ClickHandle {
  /** True until the click starts to sound. */
  readonly isPending: () => boolean
  /** Silence a pending click. One already sounding is left to decay, so it cannot pop. */
  readonly cancel: () => void
}

/** Schedule a single metronome click on the given AudioContext at `time` (sec). */
export function scheduleClick(ctx: AudioContext, time: number, isAccent: boolean): ClickHandle {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.frequency.value = isAccent ? 1200 : 800
  gain.gain.setValueAtTime(isAccent ? 1.0 : 0.5, time)
  gain.gain.exponentialRampToValueAtTime(0.001, time + CLICK_DURATION_SEC)
  osc.start(time)
  osc.stop(time + CLICK_DURATION_SEC)

  const isPending = (): boolean => ctx.currentTime <= time
  return {
    isPending,
    cancel: () => {
      if (!isPending()) return
      osc.stop()
      gain.disconnect()
    },
  }
}

/** Close `ctx` after any click still sounding has ended; closing mid-click pops. */
export function closeAfterClicks(ctx: AudioContext): void {
  setTimeout(() => void ctx.close(), CLICK_DURATION_SEC * MS_PER_SEC)
}
