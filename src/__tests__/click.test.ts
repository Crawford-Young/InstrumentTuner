import { describe, it, expect, vi } from 'vitest'
import { closeAfterClicks, scheduleClick } from '@/lib/audio/click'

function makeMockCtx() {
  const osc = { frequency: { value: 0 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }
  const gain = {
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }
  return {
    currentTime: 0,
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
})

describe('click handle', () => {
  it('cancel silences a click that has not sounded yet', () => {
    const ctx = makeMockCtx()
    const click = scheduleClick(ctx as unknown as AudioContext, 2, true)
    expect(click.isPending()).toBe(true)
    click.cancel()
    expect(ctx._osc.stop).toHaveBeenLastCalledWith()
    expect(ctx._gain.disconnect).toHaveBeenCalled()
  })

  it('cancel leaves a click that is already sounding to finish, so it cannot pop', () => {
    const ctx = makeMockCtx()
    const click = scheduleClick(ctx as unknown as AudioContext, 2, true)
    ctx.currentTime = 2.01
    expect(click.isPending()).toBe(false)
    click.cancel()
    expect(ctx._osc.stop).toHaveBeenCalledTimes(1)
    expect(ctx._gain.disconnect).not.toHaveBeenCalled()
  })
})

describe('closeAfterClicks', () => {
  it('closes the context only once a sounding click has had time to end', () => {
    vi.useFakeTimers()
    const ctx = makeMockCtx()
    closeAfterClicks(ctx as unknown as AudioContext)
    vi.advanceTimersByTime(49)
    expect(ctx.close).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(ctx.close).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
