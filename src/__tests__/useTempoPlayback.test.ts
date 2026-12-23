// src/__tests__/useTempoPlayback.test.ts
import { Activity, createElement, type ReactNode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTempoPlayback } from '@/hooks/useTempoPlayback'

let mockCurrentTime = 0
function makeMockCtx() {
  return {
    get currentTime() {
      return mockCurrentTime
    },
    state: 'running' as AudioContextState,
    sampleRate: 48000,
    destination: {},
    resume: vi.fn().mockResolvedValue(undefined),
    createOscillator: vi.fn(() => ({
      frequency: { value: 0 },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
    createGain: vi.fn(() => ({
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    close: vi.fn().mockResolvedValue(undefined),
  }
}
let mockCtx: ReturnType<typeof makeMockCtx>

/** The oscillator behind the nth scheduled click. */
function oscillator(n: number): { readonly stop: ReturnType<typeof vi.fn> } {
  return mockCtx.createOscillator.mock.results[n].value
}

/** A cancelled click is one stopped again, with no time: `stop()` means now. */
function isCancelled(n: number): boolean {
  return oscillator(n).stop.mock.calls.some((args) => args.length === 0)
}

beforeEach(() => {
  vi.useFakeTimers()
  mockCurrentTime = 0
  mockCtx = makeMockCtx()
  vi.stubGlobal(
    'AudioContext',
    vi.fn().mockImplementation(function () {
      return mockCtx
    }),
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useTempoPlayback', () => {
  it('play schedules `beats` clicks at the given bpm', () => {
    const { result } = renderHook(() => useTempoPlayback())
    act(() => result.current.play(120, 8))
    expect(mockCtx.createOscillator).toHaveBeenCalledTimes(8)
  })

  it.each(['suspended', 'interrupted'] as const)('resumes a context that is %s', (state) => {
    mockCtx.state = state
    const { result } = renderHook(() => useTempoPlayback())
    act(() => result.current.play(120, 4))
    expect(mockCtx.resume).toHaveBeenCalled()
  })

  it('reuses the AudioContext across plays', () => {
    const { result } = renderHook(() => useTempoPlayback())
    act(() => result.current.play(120, 4))
    const calls = (AudioContext as ReturnType<typeof vi.fn>).mock.calls.length
    act(() => result.current.play(100, 4))
    expect((AudioContext as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls)
  })
})

describe('useTempoPlayback silencing', () => {
  it('a replay cancels the previous train and keeps the new one', () => {
    const { result } = renderHook(() => useTempoPlayback())
    act(() => result.current.play(120, 4))
    mockCurrentTime = 0.6
    act(() => result.current.play(100, 4))
    // Clicks at 0 and 0.5 s have sounded; 1.0 and 1.5 s have not.
    expect([0, 1, 2, 3].map(isCancelled)).toEqual([false, false, true, true])
    expect([4, 5, 6, 7].map(isCancelled)).toEqual([false, false, false, false])
  })

  it('unmount silences the remaining clicks and closes the context', () => {
    const { result, unmount } = renderHook(() => useTempoPlayback())
    act(() => result.current.play(120, 4))
    mockCurrentTime = 0.2
    unmount()
    expect([0, 1, 2, 3].map(isCancelled)).toEqual([false, true, true, true])
    act(() => {
      vi.runAllTimers()
    })
    expect(mockCtx.close).toHaveBeenCalledTimes(1)
  })

  it('unmount without playing creates and closes nothing', () => {
    const { unmount } = renderHook(() => useTempoPlayback())
    unmount()
    act(() => {
      vi.runAllTimers()
    })
    expect(AudioContext).not.toHaveBeenCalled()
    expect(mockCtx.close).not.toHaveBeenCalled()
  })

  it('plays after the StrictMode mount/unmount/mount', () => {
    const { result } = renderHook(() => useTempoPlayback(), { reactStrictMode: true })
    act(() => result.current.play(120, 4))
    expect(mockCtx.createOscillator).toHaveBeenCalledTimes(4)
    expect(mockCtx.close).not.toHaveBeenCalled()
  })

  it('plays on a new context after its effects re-run on a kept component', () => {
    let mode: 'visible' | 'hidden' = 'visible'
    const wrapper = (props: { readonly children: ReactNode }) =>
      createElement(Activity, { ...props, mode })
    const { result, rerender } = renderHook(() => useTempoPlayback(), { wrapper })
    act(() => result.current.play(120, 4))
    mode = 'hidden'
    rerender()
    mode = 'visible'
    rerender()
    act(() => result.current.play(120, 4))
    expect(AudioContext).toHaveBeenCalledTimes(2)
  })
})
