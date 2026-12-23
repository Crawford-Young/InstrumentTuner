const CLICK_DURATION_SEC = 0.05
// The click itself plus the output latency, which can be a few hundred ms on Bluetooth.
// Fixed, because not every browser reports `outputLatency`.
const CLOSE_DELAY_MS = 1000
// Web Audio renders in blocks of this many frames.
const RENDER_QUANTUM_FRAMES = 128

export interface ClickHandle {
  /** True while the click can still be cancelled without a trace. */
  readonly isPending: () => boolean
  /**
   * Silence a pending click; returns whether it did. One already sounding is left to decay, so it
   * cannot pop.
   */
  readonly cancel: () => boolean
}

/** Schedule a single metronome click on the given AudioContext at `time` (sec), or now if later. */
export function scheduleClick(ctx: AudioContext, time: number, isAccent: boolean): ClickHandle {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.frequency.value = isAccent ? 1200 : 800
  const startTime = Math.max(time, ctx.currentTime)
  gain.gain.setValueAtTime(isAccent ? 1.0 : 0.5, startTime)
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + CLICK_DURATION_SEC)
  osc.start(startTime)
  osc.stop(startTime + CLICK_DURATION_SEC)

  const isPending = (): boolean => {
    // The block being rendered can't be taken back. On a stopped clock nothing is rendering, and
    // a lead would make a click that is due now impossible to cancel.
    const lead = ctx.state === 'running' ? RENDER_QUANTUM_FRAMES / ctx.sampleRate : 0
    return ctx.currentTime + lead <= startTime
  }
  return {
    isPending,
    cancel: () => {
      if (!isPending()) return false
      osc.stop()
      gain.disconnect()
      return true
    },
  }
}

/** Resume a context that is suspended, or that iOS has interrupted for a call or Siri. */
export function resumeContext(ctx: AudioContext): void {
  if (ctx.state === 'running' || ctx.state === 'closed') return
  // Rejects when the context is closed before it resumes; there is nothing left to play then.
  ctx.resume().catch(() => {})
}

/** Close `ctx` once any click still sounding has been heard; closing mid-click pops. */
export function closeAfterClicks(ctx: AudioContext): void {
  setTimeout(() => void ctx.close(), CLOSE_DELAY_MS)
}
