// src/__tests__/useTapTempo.test.ts
import { afterEach, describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTapTempo } from '@/hooks/useTapTempo'

afterEach(() => {
  vi.restoreAllMocks()
})

function setHidden(hidden: boolean): void {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden)
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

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

  it('starts over when the page was hidden between taps', () => {
    const onComplete = vi.fn()
    const { result } = renderHook(() => useTapTempo({ requiredTaps: 4, onComplete }))
    const tapAt = (timeStamp: number) => act(() => result.current.tap({ timeStamp }))
    tapAt(0)
    tapAt(500)
    setHidden(true)
    expect(result.current.tapCount).toBe(0)
    setHidden(false)

    tapAt(6500)
    tapAt(7000)
    expect(result.current.tapCount).toBe(2)
    expect(onComplete).not.toHaveBeenCalled()
    tapAt(7500)
    tapAt(8000)
    expect(onComplete.mock.calls).toEqual([[120]])
  })

  it('stops watching the page once it is gone', () => {
    const removed = vi.spyOn(document, 'removeEventListener')
    const added = vi.spyOn(document, 'addEventListener')
    const { unmount } = renderHook(() => useTapTempo({ requiredTaps: 4, onComplete: vi.fn() }))
    const listener = added.mock.calls.find(([type]) => type === 'visibilitychange')
    unmount()
    expect(listener).toBeDefined()
    expect(removed.mock.calls).toContainEqual(listener)
  })
})
