import { StrictMode } from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAudioAnalyzer } from '@/hooks/useAudioAnalyzer'
import {
  mockAnalyserNode,
  mockAudioContext,
  mockMediaStream,
  mockMediaStreamSource,
} from '@/test/setup'

interface FrameQueue {
  /** Runs every animation frame requested so far, as the browser would at `time`. */
  readonly run: (time: number) => void
}

function queueFrames(): FrameQueue {
  const pending = new Map<number, FrameRequestCallback>()
  let nextId = 1
  vi.mocked(requestAnimationFrame).mockImplementation((callback) => {
    pending.set(nextId, callback)
    return nextId++
  })
  vi.mocked(cancelAnimationFrame).mockImplementation((id) => {
    pending.delete(id)
  })
  return {
    run: (time) => {
      const due = [...pending.values()]
      pending.clear()
      due.forEach((callback) => callback(time))
    },
  }
}

interface FakeStream {
  readonly stream: MediaStream
  readonly stopTrack: ReturnType<typeof vi.fn>
  readonly unplug: () => void
}

function fakeStream(): FakeStream {
  const stopTrack = vi.fn()
  const track = Object.assign(new EventTarget(), { stop: stopTrack })
  return {
    stream: { getTracks: () => [track] } as unknown as MediaStream,
    stopTrack,
    unplug: () => act(() => void track.dispatchEvent(new Event('ended'))),
  }
}

interface PendingPrompt {
  readonly allow: (stream: MediaStream) => Promise<void>
  readonly deny: () => Promise<void>
}

// Leaves the next getUserMedia call waiting, like an unanswered permission prompt.
function holdPrompt(): PendingPrompt {
  const { promise, resolve, reject } = Promise.withResolvers<MediaStream>()
  vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValueOnce(promise)
  return {
    allow: (stream) => act(async () => resolve(stream)),
    deny: () => act(async () => reject(new DOMException('Denied', 'NotAllowedError'))),
  }
}

afterEach(() => {
  vi.mocked(requestAnimationFrame).mockImplementation(() => 1)
  vi.mocked(cancelAnimationFrame).mockImplementation(() => undefined)
  mockAudioContext.state = 'running'
})

describe('useAudioAnalyzer', () => {
  it('starts with isRunning false, no error, and null data', () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    expect(result.current.isRunning).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.timeDomainData).toBeNull()
  })

  it('sets isRunning true after start()', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.isRunning).toBe(true)
  })

  it('calls getUserMedia with raw audio constraints (no browser DSP)', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    })
  })

  it('creates AudioContext with 44100 sample rate', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(AudioContext).toHaveBeenCalledWith({ sampleRate: 44100 })
  })

  it('creates AnalyserNode and sets fftSize', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(mockAudioContext.createAnalyser).toHaveBeenCalled()
    expect(mockAnalyserNode.fftSize).toBe(8192)
  })

  it('connects the microphone straight to the analyser, with no filter between', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(mockMediaStreamSource.connect.mock.calls).toEqual([[mockAnalyserNode]])
  })

  it('sets error to denied when getUserMedia throws NotAllowedError', async () => {
    const notAllowed = new DOMException('Denied', 'NotAllowedError')
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      notAllowed,
    )
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.error).toBe('denied')
    expect(result.current.isRunning).toBe(false)
  })

  it('sets error to denied when getUserMedia throws SecurityError', async () => {
    const securityErr = new DOMException('Insecure context', 'SecurityError')
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      securityErr,
    )
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.error).toBe('denied')
    expect(result.current.isRunning).toBe(false)
  })

  it('sets error to no-input when getUserMedia throws NotFoundError', async () => {
    const notFound = new DOMException('No device', 'NotFoundError')
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      notFound,
    )
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.error).toBe('no-input')
    expect(result.current.isRunning).toBe(false)
  })

  it('sets error to busy when getUserMedia throws NotReadableError', async () => {
    const notReadable = new DOMException('Device busy', 'NotReadableError')
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      notReadable,
    )
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.error).toBe('busy')
    expect(result.current.isRunning).toBe(false)
  })

  it('sets error to unsupported when navigator.mediaDevices.getUserMedia is missing', async () => {
    const originalMediaDevices = navigator.mediaDevices
    const nav = global.navigator as unknown as { mediaDevices: unknown }
    nav.mediaDevices = undefined
    try {
      const { result } = renderHook(() => useAudioAnalyzer())
      await act(async () => {
        await result.current.start()
      })
      expect(result.current.error).toBe('unsupported')
      expect(result.current.isRunning).toBe(false)

      nav.mediaDevices = {}
      await act(async () => {
        await result.current.start()
      })
      expect(result.current.error).toBe('unsupported')
    } finally {
      nav.mediaDevices = originalMediaDevices
    }
  })

  it('sets error to suspended on other failures', async () => {
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('Some error'),
    )
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.error).toBe('suspended')
  })

  it('forgets everything about the microphone after stop()', async () => {
    const frames = queueFrames()
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    act(() => frames.run(0))
    act(() => {
      result.current.stop()
    })
    expect(result.current.isRunning).toBe(false)
    expect(result.current.timeDomainData).toBeNull()
  })

  it('stops all tracks on stop()', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    act(() => {
      result.current.stop()
    })
    const track = mockMediaStream.getTracks()[0]
    expect(track.stop).toHaveBeenCalled()
  })

  it('closes AudioContext on stop()', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    act(() => {
      result.current.stop()
    })
    expect(mockAudioContext.close).toHaveBeenCalled()
  })

  it('guards against double-start: second start() returns early', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    const callsBefore = (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mock.calls
      .length
    // Calling start again while already running should return early
    await act(async () => {
      await result.current.start()
    })
    const callsAfter = (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mock.calls
      .length
    // Second start() should return early without calling getUserMedia again
    expect(callsAfter).toBe(callsBefore)
    expect(result.current.isRunning).toBe(true)
    // Verify that calling start a third time also doesn't call getUserMedia
    await act(async () => {
      await result.current.start()
    })
    expect(
      (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mock.calls.length,
    ).toBe(callsBefore)
  })

  it('clears error on subsequent start()', async () => {
    const notAllowed = new DOMException('Denied', 'NotAllowedError')
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      notAllowed,
    )
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.error).toBe('denied')
    // Stop first to clear the context ref, then subsequent start clears error
    act(() => {
      result.current.stop()
    })
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      mockMediaStream,
    )
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.error).toBeNull()
  })

  it.each(['suspended', 'interrupted'] as const)('resumes a context that is %s', async (state) => {
    const originalState = mockAudioContext.state
    ;(mockAudioContext as { state: AudioContextState }).state = state
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(mockAudioContext.resume).toHaveBeenCalled()
    ;(mockAudioContext as { state: AudioContextState }).state = originalState
  })

  it('loop fills timeDomainData when refs are populated', async () => {
    let capturedCallback: FrameRequestCallback | null = null
    ;(global.requestAnimationFrame as ReturnType<typeof vi.fn>).mockImplementationOnce(
      (cb: FrameRequestCallback) => {
        capturedCallback = cb
        return 1
      },
    )
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    // Invoke the loop once with a stub rAF that doesn't recurse
    ;(global.requestAnimationFrame as ReturnType<typeof vi.fn>).mockImplementationOnce(() => 2)
    act(() => {
      capturedCallback?.(0)
    })
    expect(result.current.timeDomainData).not.toBeNull()
  })

  it('loop returns early when analyserRef is null', async () => {
    // Capture the loop callback on the first rAF call
    let capturedCallback: FrameRequestCallback | null = null
    ;(global.requestAnimationFrame as ReturnType<typeof vi.fn>).mockImplementationOnce(
      (cb: FrameRequestCallback) => {
        capturedCallback = cb
        return 1
      },
    )
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    // Stop clears refs, then invoke the captured callback — it should hit the early return
    act(() => {
      result.current.stop()
    })
    // capturedCallback is the loop function; calling it with null refs should be a no-op
    ;(global.requestAnimationFrame as ReturnType<typeof vi.fn>).mockImplementationOnce(() => 2)
    act(() => {
      capturedCallback?.(0)
    })
    // After the early return the state should remain null (no setTimeDomainData call)
    expect(result.current.timeDomainData).toBeNull()
  })

  it('visibilitychange hides tab: cancels rAF when rafRef is set', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    const callsBefore = (global.cancelAnimationFrame as ReturnType<typeof vi.fn>).mock.calls.length
    act(() => {
      Object.defineProperty(document, 'hidden', { value: true, writable: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    const callsAfter = (global.cancelAnimationFrame as ReturnType<typeof vi.fn>).mock.calls.length
    expect(callsAfter).toBeGreaterThan(callsBefore)
    Object.defineProperty(document, 'hidden', { value: false, writable: true, configurable: true })
  })

  it('visibilitychange hides tab: skips cancelAnimationFrame when rafRef is null', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    // Stop first so rafRef becomes null
    act(() => {
      result.current.stop()
    })
    vi.clearAllMocks()
    ;(global.navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValue(
      mockMediaStream,
    )
    // Trigger hide with rafRef already null — cancelAnimationFrame should NOT be called
    act(() => {
      Object.defineProperty(document, 'hidden', { value: true, writable: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(global.cancelAnimationFrame).not.toHaveBeenCalled()
    Object.defineProperty(document, 'hidden', { value: false, writable: true, configurable: true })
  })

  it('visibilitychange shows tab: schedules rAF when isRunning', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    // First simulate hide to clear rafRef
    act(() => {
      Object.defineProperty(document, 'hidden', { value: true, writable: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    vi.clearAllMocks()
    ;(global.navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValue(
      mockMediaStream,
    )
    // Now simulate show while isRunning is true
    act(() => {
      Object.defineProperty(document, 'hidden', {
        value: false,
        writable: true,
        configurable: true,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(global.requestAnimationFrame).toHaveBeenCalled()
    Object.defineProperty(document, 'hidden', { value: false, writable: true, configurable: true })
  })

  it('visibilitychange shows tab: does not schedule rAF when not running', () => {
    // isRunning is false by default; showing tab should be a no-op
    renderHook(() => useAudioAnalyzer())
    vi.clearAllMocks()
    ;(global.navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValue(
      mockMediaStream,
    )
    act(() => {
      Object.defineProperty(document, 'hidden', {
        value: false,
        writable: true,
        configurable: true,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(global.requestAnimationFrame).not.toHaveBeenCalled()
  })

  it('stops tracks and closes context when AudioContext throws after getUserMedia', async () => {
    ;(AudioContext as ReturnType<typeof vi.fn>).mockImplementationOnce(() => {
      throw new Error('AudioContext failed')
    })
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.error).toBe('suspended')
    const track = mockMediaStream.getTracks()[0]
    expect(track.stop).toHaveBeenCalled()
  })
})

describe('useAudioAnalyzer sampling', () => {
  it('hands over new samples on every animation frame', async () => {
    const frames = queueFrames()
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    const SCREEN_HZ = 144
    const buffers = new Set<Float32Array>()
    for (let frame = 0; frame < SCREEN_HZ; frame++) {
      act(() => frames.run((frame * 1000) / SCREEN_HZ))
      buffers.add(result.current.timeDomainData!)
    }
    expect(buffers.size).toBe(SCREEN_HZ)
  })

  it('runs one loop, not two, when the prompt is answered while the tab is hidden', async () => {
    const setHidden = (hidden: boolean) =>
      act(() => {
        Object.defineProperty(document, 'hidden', {
          value: hidden,
          writable: true,
          configurable: true,
        })
        document.dispatchEvent(new Event('visibilitychange'))
      })
    const frames = queueFrames()
    const { result } = renderHook(() => useAudioAnalyzer())
    setHidden(true)
    await act(async () => {
      await result.current.start()
    })
    setHidden(false)
    const requestsBefore = vi.mocked(requestAnimationFrame).mock.calls.length
    act(() => frames.run(0))
    expect(vi.mocked(requestAnimationFrame).mock.calls.length - requestsBefore).toBe(1)
  })
})

describe('useAudioAnalyzer microphone ownership', () => {
  it('opens one microphone when Start is pressed twice before the prompt is answered', async () => {
    const prompt = holdPrompt()
    const { stream, stopTrack } = fakeStream()
    const { result } = renderHook(() => useAudioAnalyzer())
    act(() => {
      void result.current.start()
      void result.current.start()
    })
    await prompt.allow(stream)

    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1)
    expect(result.current.isRunning).toBe(true)
    act(() => result.current.stop())
    expect(stopTrack).toHaveBeenCalled()
  })

  it.each(['stop', 'unmount'] as const)(
    'releases a microphone granted after %s and does not start listening',
    async (ending) => {
      const prompt = holdPrompt()
      const { stream, stopTrack } = fakeStream()
      const { result, unmount } = renderHook(() => useAudioAnalyzer())
      act(() => {
        void result.current.start()
      })
      if (ending === 'stop') act(() => result.current.stop())
      else unmount()
      await prompt.allow(stream)

      expect(stopTrack).toHaveBeenCalled()
      expect(AudioContext).not.toHaveBeenCalled()
      expect(result.current.isRunning).toBe(false)
    },
  )

  it('keeps the second microphone when an abandoned first prompt is answered late', async () => {
    const firstPrompt = holdPrompt()
    const secondPrompt = holdPrompt()
    const abandoned = fakeStream()
    const wanted = fakeStream()
    const { result } = renderHook(() => useAudioAnalyzer())
    act(() => {
      void result.current.start()
      result.current.stop()
      void result.current.start()
    })
    await secondPrompt.allow(wanted.stream)
    await firstPrompt.allow(abandoned.stream)

    expect(abandoned.stopTrack).toHaveBeenCalled()
    expect(wanted.stopTrack).not.toHaveBeenCalled()
    expect(result.current.isRunning).toBe(true)
  })

  it('shows no error when a prompt is refused after stop', async () => {
    const prompt = holdPrompt()
    const { result } = renderHook(() => useAudioAnalyzer())
    act(() => {
      void result.current.start()
      result.current.stop()
    })
    await prompt.deny()
    expect(result.current.error).toBeNull()
  })

  it('does not start listening when stopped while the audio context is resuming', async () => {
    const frames = queueFrames()
    const resuming = Promise.withResolvers<void>()
    mockAudioContext.state = 'suspended'
    mockAudioContext.resume.mockReturnValueOnce(resuming.promise)
    const { stream, stopTrack } = fakeStream()
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValueOnce(stream)
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      void result.current.start()
    })
    mockAudioContext.state = 'running'
    act(() => result.current.stop())
    await act(async () => resuming.resolve())
    act(() => frames.run(0))

    expect(stopTrack).toHaveBeenCalled()
    expect(mockAudioContext.close).toHaveBeenCalled()
    expect(result.current.isRunning).toBe(false)
    expect(result.current.timeDomainData).toBeNull()
  })

  it.each(['suspended', 'interrupted'] as const)(
    'can be stopped and started again when a context that is %s never resumes',
    async (state) => {
      mockAudioContext.state = state
      mockAudioContext.resume.mockReturnValueOnce(new Promise(() => undefined))
      const stuck = fakeStream()
      const fresh = fakeStream()
      vi.mocked(navigator.mediaDevices.getUserMedia)
        .mockResolvedValueOnce(stuck.stream)
        .mockResolvedValueOnce(fresh.stream)
      const { result } = renderHook(() => useAudioAnalyzer())
      await act(async () => {
        void result.current.start()
      })
      // The microphone is open, so the button has to say Stop.
      expect(result.current.isRunning).toBe(true)

      act(() => result.current.stop())
      expect(stuck.stopTrack).toHaveBeenCalled()
      expect(result.current.isRunning).toBe(false)

      mockAudioContext.state = 'running'
      await act(async () => {
        await result.current.start()
      })
      expect(fresh.stopTrack).not.toHaveBeenCalled()
      expect(result.current.isRunning).toBe(true)
    },
  )

  it('closes the microphone and says so when the audio context refuses to start', async () => {
    mockAudioContext.state = 'suspended'
    mockAudioContext.resume.mockRejectedValueOnce(new DOMException('No', 'InvalidStateError'))
    const { stream, stopTrack } = fakeStream()
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValueOnce(stream)
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })

    expect(stopTrack).toHaveBeenCalled()
    expect(result.current.isRunning).toBe(false)
    expect(result.current.error).toBe('suspended')
  })

  it('starts when the user allows the microphone after first denying it', async () => {
    const prompt = holdPrompt()
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      void result.current.start()
    })
    await prompt.deny()
    expect(result.current.error).toBe('denied')

    await act(async () => {
      await result.current.start()
    })

    expect(result.current.isRunning).toBe(true)
    expect(result.current.error).toBeNull()
  })

  it('stops and asks for a microphone when the one in use is unplugged', async () => {
    const { stream, unplug } = fakeStream()
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValueOnce(stream)
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    unplug()

    expect(result.current.isRunning).toBe(false)
    expect(result.current.error).toBe('no-input')
    expect(mockAudioContext.close).toHaveBeenCalled()
  })

  it('starts under StrictMode, which mounts, unmounts and mounts again', async () => {
    const { result } = renderHook(() => useAudioAnalyzer(), { wrapper: StrictMode })
    await act(async () => {
      await result.current.start()
    })
    expect(result.current.isRunning).toBe(true)
  })
})

describe('useAudioAnalyzer with a microphone that sends nothing', () => {
  const hear = (level: number) =>
    mockAnalyserNode.getFloatTimeDomainData.mockImplementation((array: Float32Array) =>
      array.fill(level),
    )

  it('says so after four seconds, still listening, until sound arrives', async () => {
    const frames = queueFrames()
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    act(() => frames.run(1000))
    act(() => frames.run(4999))
    expect(result.current.error).toBeNull()
    act(() => frames.run(5000))
    expect(result.current.error).toBe('silent')
    expect(result.current.isRunning).toBe(true)

    hear(0.0001)
    act(() => frames.run(5016))
    expect(result.current.error).toBeNull()
  })

  it('says nothing in a quiet room, where the microphone still hears a little', async () => {
    hear(0.0001)
    const frames = queueFrames()
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    act(() => frames.run(0))
    act(() => frames.run(60_000))
    expect(result.current.error).toBeNull()
  })

  it('drops the message on stop', async () => {
    const frames = queueFrames()
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    act(() => frames.run(0))
    act(() => frames.run(4000))
    expect(result.current.error).toBe('silent')
    act(() => result.current.stop())
    expect(result.current.error).toBeNull()
  })

  it('waits another four seconds after an interruption, and drops the message during one', async () => {
    const frames = queueFrames()
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    act(() => frames.run(0))
    act(() => frames.run(4000))
    expect(result.current.error).toBe('silent')

    mockAudioContext.state = 'suspended'
    await act(async () => frames.run(4100))
    expect(result.current.error).toBeNull()

    mockAudioContext.state = 'running'
    act(() => frames.run(9000))
    act(() => frames.run(12_999))
    expect(result.current.error).toBeNull()
    act(() => frames.run(13_000))
    expect(result.current.error).toBe('silent')
  })

  it('does not count the time the tab was hidden', async () => {
    const frames = queueFrames()
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    act(() => frames.run(0))
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    hidden.mockRestore()
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    act(() => frames.run(60_000))
    expect(result.current.error).toBeNull()
  })
})

describe('useAudioAnalyzer when the audio context is interrupted', () => {
  it.each(['suspended', 'interrupted'] as const)(
    'drops the last reading while %s, and reads again once the browser allows it',
    async (state) => {
      const frames = queueFrames()
      const { result } = renderHook(() => useAudioAnalyzer())
      await act(async () => {
        await result.current.start()
      })
      act(() => frames.run(0))
      expect(result.current.timeDomainData).not.toBeNull()

      mockAudioContext.state = state
      mockAudioContext.resume.mockRejectedValueOnce(new DOMException('No', 'InvalidStateError'))
      await act(async () => frames.run(100))
      expect(result.current.timeDomainData).toBeNull()
      expect(result.current.isRunning).toBe(true)
      expect(mockAudioContext.resume).toHaveBeenCalledTimes(1)

      // The browser refused, so it is asked again.
      await act(async () => frames.run(200))
      expect(result.current.timeDomainData).toBeNull()
      expect(mockAudioContext.resume).toHaveBeenCalledTimes(2)

      mockAudioContext.state = 'running'
      act(() => frames.run(300))
      expect(result.current.timeDomainData).not.toBeNull()
    },
  )

  it('ignores the first resume failing once a later one has the audio running', async () => {
    const frames = queueFrames()
    const first = Promise.withResolvers<void>()
    mockAudioContext.state = 'suspended'
    mockAudioContext.resume.mockReturnValueOnce(first.promise)
    const { stream, stopTrack } = fakeStream()
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValueOnce(stream)
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      void result.current.start()
    })
    await act(async () => frames.run(0))
    mockAudioContext.state = 'running'
    await act(async () => first.reject(new DOMException('No', 'InvalidStateError')))

    expect(result.current.error).toBeNull()
    expect(result.current.isRunning).toBe(true)
    expect(stopTrack).not.toHaveBeenCalled()
  })

  it('reads once a context that was slow to start is running', async () => {
    const frames = queueFrames()
    mockAudioContext.state = 'suspended'
    mockAudioContext.resume.mockReturnValueOnce(new Promise(() => undefined))
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      void result.current.start()
    })
    act(() => frames.run(0))
    expect(result.current.timeDomainData).toBeNull()

    mockAudioContext.state = 'running'
    act(() => frames.run(100))
    expect(result.current.timeDomainData).not.toBeNull()
  })
})
