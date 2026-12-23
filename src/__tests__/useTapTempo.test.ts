// src/__tests__/useTapTempo.test.ts
import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTapTempo } from '@/hooks/useTapTempo'

describe('useTapTempo', () => {
  it('counts taps', () => {
    const { result } = renderHook(() => useTapTempo({ requiredTaps: 4, onComplete: vi.fn() }))
    expect(result.current.tapCount).toBe(0)
    act(() => {
      result.current.tap({ timeStamp: 0 })
    })
    expect(result.current.tapCount).toBe(1)
  })

  it('fires onComplete with averaged bpm on final tap', () => {
    const onComplete = vi.fn()
    const { result } = renderHook(() => useTapTempo({ requiredTaps: 4, onComplete }))
    act(() => {
      result.current.tap({ timeStamp: 0 })
      result.current.tap({ timeStamp: 500 })
      result.current.tap({ timeStamp: 1000 })
      result.current.tap({ timeStamp: 1500 })
    })
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete).toHaveBeenCalledWith(120) // 500ms intervals -> 120 bpm
  })

  it('does not call onComplete when single tap yields null bpm (requiredTaps: 1)', () => {
    const onComplete = vi.fn()
    const { result } = renderHook(() => useTapTempo({ requiredTaps: 1, onComplete }))
    act(() => {
      result.current.tap({ timeStamp: 0 })
    })
    expect(onComplete).not.toHaveBeenCalled()
    expect(result.current.tapCount).toBe(1)
  })

  it('reset clears tap count', () => {
    const { result } = renderHook(() => useTapTempo({ requiredTaps: 4, onComplete: vi.fn() }))
    act(() => {
      result.current.tap({ timeStamp: 0 })
    })
    act(() => result.current.reset())
    expect(result.current.tapCount).toBe(0)
  })

  it('counts every tap, so waiting cannot throw away a bad run', () => {
    const onComplete = vi.fn()
    const { result } = renderHook(() => useTapTempo({ requiredTaps: 4, onComplete }))
    for (const timeStamp of [0, 500, 10_500, 11_000]) {
      act(() => result.current.tap({ timeStamp }))
    }
    expect(result.current.tapCount).toBe(4)
    expect(onComplete.mock.calls).toEqual([[16]])
  })
})
