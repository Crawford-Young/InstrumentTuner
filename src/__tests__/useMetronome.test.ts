import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useMetronome } from '@/hooks/useMetronome'

let mockCurrentTime = 0

interface MockCtx {
  currentTime: number
  state: AudioContextState
  sampleRate: number
  destination: object
  resume: ReturnType<typeof vi.fn>
  createOscillator: ReturnType<typeof vi.fn>
  createGain: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
}

function makeMockCtx(): MockCtx {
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

describe('useMetronome', () => {
  it('returns correct initial state', () => {
    const { result } = renderHook(() => useMetronome())
    expect(result.current.isPlaying).toBe(false)
    expect(result.current.bpm).toBe(120)
    expect(result.current.beatsPerMeasure).toBe(4)
    expect(result.current.currentBeat).toBe(0)
  })

  it('setBpm clamps to [40, 240]', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.setBpm(10)
    })
    expect(result.current.bpm).toBe(40)
    act(() => {
      result.current.setBpm(999)
    })
    expect(result.current.bpm).toBe(240)
  })

  it('setBpm rounds to integer', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.setBpm(132.7)
    })
    expect(result.current.bpm).toBe(133)
  })

  it('setBpm accepts valid value', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.setBpm(90)
    })
    expect(result.current.bpm).toBe(90)
  })

  it('setBeatsPerMeasure updates state', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.setBeatsPerMeasure(3)
    })
    expect(result.current.beatsPerMeasure).toBe(3)
  })

  it('start sets isPlaying true and creates AudioContext', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.start()
    })
    expect(result.current.isPlaying).toBe(true)
    expect(AudioContext).toHaveBeenCalled()
  })

  it('start schedules at least one click immediately', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.start()
    })
    expect(mockCtx.createOscillator).toHaveBeenCalled()
    expect(mockCtx.createGain).toHaveBeenCalled()
  })

  it('start resumes suspended AudioContext', () => {
    mockCtx.state = 'suspended' as AudioContextState
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.start()
    })
    expect(mockCtx.resume).toHaveBeenCalled()
  })

  it('stop sets isPlaying false and resets currentBeat', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.start()
    })
    act(() => {
      result.current.stop()
    })
    expect(result.current.isPlaying).toBe(false)
    expect(result.current.currentBeat).toBe(0)
  })

  it('stop before start does not throw', () => {
    const { result } = renderHook(() => useMetronome())
    expect(() => {
      act(() => {
        result.current.stop()
      })
    }).not.toThrow()
  })

  it('stop clears the scheduler timeout', () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout')
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.start()
    })
    act(() => {
      result.current.stop()
    })
    expect(clearTimeoutSpy).toHaveBeenCalled()
  })

  it('scheduler reschedules itself after lookahead interval', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.start()
    })
    const callsBefore = mockCtx.createOscillator.mock.calls.length
    mockCurrentTime = 0.45
    act(() => {
      vi.advanceTimersByTime(25)
    })
    expect(mockCtx.createOscillator.mock.calls.length).toBeGreaterThan(callsBefore)
  })

  it('tapTempo with single tap does not change bpm', () => {
    const { result } = renderHook(() => useMetronome())
    const initialBpm = result.current.bpm
    act(() => {
      result.current.tapTempo({ timeStamp: 1000 })
    })
    expect(result.current.bpm).toBe(initialBpm)
  })

  it('tapTempo two taps 500ms apart → 120 bpm', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.tapTempo({ timeStamp: 0 })
      result.current.tapTempo({ timeStamp: 500 })
    })
    expect(result.current.bpm).toBe(120)
  })

  it('tapTempo two taps 1000ms apart → 60 bpm', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.tapTempo({ timeStamp: 0 })
      result.current.tapTempo({ timeStamp: 1000 })
    })
    expect(result.current.bpm).toBe(60)
  })

  it('tapTempo averages multiple intervals', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.tapTempo({ timeStamp: 0 })
      result.current.tapTempo({ timeStamp: 600 })
      result.current.tapTempo({ timeStamp: 1200 })
    })
    expect(result.current.bpm).toBe(100)
  })

  it('tapTempo starts over after a pause', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.tapTempo({ timeStamp: 0 })
    })
    act(() => {
      result.current.tapTempo({ timeStamp: 3001 })
    })
    // The first tap is from before the pause, so there is no interval yet.
    expect(result.current.bpm).toBe(120)
  })

  /** Tap with these gaps (ms) and return the BPM shown after each tap. */
  function tapWithGaps(gaps: readonly number[]): readonly number[] {
    const { result } = renderHook(() => useMetronome())
    let timeStamp = 0
    return gaps.map((gap) => {
      timeStamp += gap
      act(() => result.current.tapTempo({ timeStamp }))
      return result.current.bpm
    })
  }

  it('tapTempo averages the last five taps at 40 BPM too', () => {
    // The last interval alone reads 41, the first four average to exactly 40.
    expect(tapWithGaps([0, 1540, 1460, 1540, 1460]).at(-1)).toBe(40)
  })

  it('tapTempo does not mix the taps before a missed beat into the new measurement', () => {
    // 1.8 s is under the pause limit, but it is no beat at 120 BPM.
    expect(tapWithGaps([0, 500, 500, 500, 1800, 500, 500])).toEqual([
      120, 120, 120, 120, 120, 120, 120,
    ])
  })

  it('tapTempo starts over after 3 s, however slow the taps before', () => {
    expect(tapWithGaps([0, 2900, 4900, 500, 500])).toEqual([120, 40, 40, 120, 120])
  })

  it('tapTempo forgets all but the last five taps', () => {
    expect(tapWithGaps([0, 600, 600, 600, 600, 500, 500, 500, 500]).at(-1)).toBe(120)
  })

  it('start reuses existing AudioContext on second call', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      result.current.start()
    })
    const callCount = (AudioContext as ReturnType<typeof vi.fn>).mock.calls.length
    act(() => {
      result.current.start()
    })
    expect((AudioContext as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callCount)
  })

  it('tapTempo discards oldest tap when history exceeds MAX_TAP_COUNT', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      for (let i = 0; i < 7; i++) {
        result.current.tapTempo({ timeStamp: i * 300 })
      }
    })
    expect(result.current.bpm).toBe(200)
  })

  it('tapTempo caps history at MAX_TAP_COUNT entries', () => {
    const { result } = renderHook(() => useMetronome())
    act(() => {
      for (let i = 0; i < 8; i++) {
        result.current.tapTempo({ timeStamp: i * 500 })
      }
    })
    expect(result.current.bpm).toBe(120)
  })
})

describe('useMetronome silencing', () => {
  /** Start, then advance so the second beat (0.5 s) is queued but not yet sounding. */
  function startWithQueuedClick() {
    const hook = renderHook(() => useMetronome())
    act(() => hook.result.current.start())
    mockCurrentTime = 0.45
    act(() => {
      vi.advanceTimersByTime(25)
    })
    expect(mockCtx.createOscillator).toHaveBeenCalledTimes(2)
    return hook
  }

  it('stop cancels a queued click that has not sounded', () => {
    const { result } = startWithQueuedClick()
    act(() => result.current.stop())
    expect(isCancelled(1)).toBe(true)
    expect(isCancelled(0)).toBe(false)
  })

  it('unmount cancels queued clicks', () => {
    const { unmount } = startWithQueuedClick()
    unmount()
    expect(isCancelled(1)).toBe(true)
  })

  it('unmount stops the scheduler and the visual timeouts', () => {
    const { unmount } = startWithQueuedClick()
    unmount()
    mockCurrentTime = 10
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(mockCtx.createOscillator).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('unmount closes the AudioContext', () => {
    const { unmount } = startWithQueuedClick()
    unmount()
    act(() => {
      vi.runAllTimers()
    })
    expect(mockCtx.close).toHaveBeenCalledTimes(1)
  })

  it('unmount before start creates and closes nothing', () => {
    const { unmount } = renderHook(() => useMetronome())
    unmount()
    act(() => {
      vi.runAllTimers()
    })
    expect(AudioContext).not.toHaveBeenCalled()
    expect(mockCtx.close).not.toHaveBeenCalled()
  })

  it('starts after the StrictMode mount/unmount/mount', () => {
    const { result } = renderHook(() => useMetronome(), { reactStrictMode: true })
    act(() => result.current.start())
    expect(result.current.isPlaying).toBe(true)
    expect(mockCtx.createOscillator).toHaveBeenCalledTimes(1)
    expect(mockCtx.close).not.toHaveBeenCalled()
  })
})
