import { describe, it, expect, vi } from 'vitest'
import { closeAfterClicks, resumeContext, scheduleClick } from '@/lib/audio/click'

function makeMockCtx() {
  const osc = { frequency: { value: 0 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }
  const gain = {
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }
  return {
    currentTime: 0,
    sampleRate: 48000,
    state: 'running' as AudioContextState,
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    destination: {},
    createOscillator: vi.fn(() => osc),
    createGain: vi.fn(() => gain),
    _osc: osc,
    _gain: gain,
  }
}

describe('scheduleClick', () => {
  it('accent click uses 1200Hz and gain 1.0', () => {
    const ctx = makeMockCtx()
    scheduleClick(ctx as unknown as AudioContext, 2, true)
    expect(ctx._osc.frequency.value).toBe(1200)
    expect(ctx._gain.gain.setValueAtTime).toHaveBeenCalledWith(1.0, 2)
    expect(ctx._osc.start).toHaveBeenCalledWith(2)
    expect(ctx._osc.stop).toHaveBeenCalledWith(2.05)
  })

  it('non-accent click uses 800Hz and gain 0.5', () => {
    const ctx = makeMockCtx()
    scheduleClick(ctx as unknown as AudioContext, 0, false)
    expect(ctx._osc.frequency.value).toBe(800)
    expect(ctx._gain.gain.setValueAtTime).toHaveBeenCalledWith(0.5, 0)
  })

  it('plays a click whose time has gone by in full from now, not cut short', () => {
    const ctx = makeMockCtx()
    ctx.currentTime = 3
    scheduleClick(ctx as unknown as AudioContext, 2.99, false)
    expect(ctx._gain.gain.setValueAtTime).toHaveBeenCalledWith(0.5, 3)
    expect(ctx._osc.start).toHaveBeenCalledWith(3)
    expect(ctx._osc.stop).toHaveBeenCalledWith(3.05)
  })
})

describe('click handle', () => {
  it('cancel silences a click that has not sounded yet', () => {
    const ctx = makeMockCtx()
    const click = scheduleClick(ctx as unknown as AudioContext, 2, true)
    expect(click.isPending()).toBe(true)
    expect(click.cancel()).toBe(true)
    expect(ctx._osc.stop).toHaveBeenLastCalledWith()
    expect(ctx._gain.disconnect).toHaveBeenCalled()
  })

  it('cancel leaves a click that is already sounding to finish, so it cannot pop', () => {
    const ctx = makeMockCtx()
    const click = scheduleClick(ctx as unknown as AudioContext, 2, true)
    ctx.currentTime = 2.01
    expect(click.isPending()).toBe(false)
    expect(click.cancel()).toBe(false)
    expect(ctx._osc.stop).toHaveBeenCalledTimes(1)
    expect(ctx._gain.disconnect).not.toHaveBeenCalled()
  })

  it('leaves a click alone in the last render quantum, which is too late to stop it cleanly', () => {
    const ctx = makeMockCtx()
    const click = scheduleClick(ctx as unknown as AudioContext, 2, true)
    ctx.currentTime = 2 - 127 / ctx.sampleRate
    expect(click.cancel()).toBe(false)
    ctx.currentTime = 2 - 129 / ctx.sampleRate
    expect(click.cancel()).toBe(true)
  })

  it('can still cancel a click due now on a suspended context, whose clock stands still', () => {
    const ctx = makeMockCtx()
    ctx.state = 'suspended'
    const click = scheduleClick(ctx as unknown as AudioContext, 0, true)
    expect(click.cancel()).toBe(true)
  })
})

describe('resumeContext', () => {
  it.each(['suspended', 'interrupted'] as const)('resumes a context that is %s', (state) => {
    const ctx = { ...makeMockCtx(), state }
    resumeContext(ctx as unknown as AudioContext)
    expect(ctx.resume).toHaveBeenCalledTimes(1)
  })

  it.each(['running', 'closed'] as const)('leaves a context that is %s', (state) => {
    const ctx = { ...makeMockCtx(), state }
    resumeContext(ctx as unknown as AudioContext)
    expect(ctx.resume).not.toHaveBeenCalled()
  })

  it('handles a resume that rejects because the context was closed meanwhile', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    // Not a vi.fn: the spy would handle the rejection itself.
    const resume = () => Promise.reject(new Error('closed'))
    const ctx = { ...makeMockCtx(), state: 'suspended', resume }
    resumeContext(ctx as unknown as AudioContext)
    await new Promise((resolve) => setTimeout(resolve, 0))
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })
})

describe('closeAfterClicks', () => {
  it('waits for a sounding click to end and leave a slow output such as Bluetooth', () => {
    vi.useFakeTimers()
    const ctx = makeMockCtx()
    closeAfterClicks(ctx as unknown as AudioContext)
    vi.advanceTimersByTime(500)
    expect(ctx.close).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(ctx.close).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
