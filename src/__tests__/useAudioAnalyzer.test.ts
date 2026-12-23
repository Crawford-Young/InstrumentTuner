import { StrictMode } from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAudioAnalyzer } from '@/hooks/useAudioAnalyzer'
import { centDeviation, detectPitchYIN } from '@/lib/pitch'
import {
  mockAnalyserNode,
  mockAudioContext,
  mockBiquadFilterNode,
  mockMediaStream,
  mockMediaStreamSource,
} from '@/test/setup'
import { HUM, PLUCK, RMS_LEVEL, highPass, makeNoise, makeTone } from '@/test/signals'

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

/** What reaches the analyser through the nodes that start() created and connected. */
function analysed(heard: Float32Array): Float32Array {
  const { frequency, Q } = mockBiquadFilterNode
  const filterWired = mockMediaStreamSource.connect.mock.calls[0][0] === mockBiquadFilterNode
  return filterWired ? highPass(heard, 44100, frequency.value, Q.value) : heard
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

  it("creates the AudioContext at the device's own sample rate", async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    // Forcing a rate makes older Firefox throw when the microphone runs at another one.
    expect(AudioContext).toHaveBeenCalledWith()
  })

  it.each([44100, 48000, 96000, 192000, 384000])(
    'at %i Hz reports the rate and hands the detector a buffer it can read',
    async (sampleRate) => {
      mockAudioContext.sampleRate = sampleRate
      mockAnalyserNode.getFloatTimeDomainData.mockImplementation((array: Float32Array) => {
        array.set(makeTone(110, array.length, sampleRate, PLUCK))
        return array
      })
      const frames = queueFrames()
      const { result } = renderHook(() => useAudioAnalyzer())
      await act(async () => {
        await result.current.start()
      })
      act(() => frames.run(0))
      mockAudioContext.sampleRate = 44100

      expect(mockAnalyserNode.fftSize).toBeLessThanOrEqual(32768)
      expect(result.current.sampleRate).toBe(sampleRate)
      const read = detectPitchYIN(result.current.timeDomainData!, sampleRate)
      expect(Math.abs(centDeviation(read!, 110))).toBeLessThan(3.5)
    },
  )

  it('creates AnalyserNode and sets fftSize', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(mockAudioContext.createAnalyser).toHaveBeenCalled()
  })

  it('puts the hum filter between the microphone and the analyser', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    expect(mockMediaStreamSource.connect.mock.calls).toEqual([[mockBiquadFilterNode]])
    expect(mockBiquadFilterNode.connect.mock.calls).toEqual([[mockAnalyserNode]])
    expect(mockBiquadFilterNode.type).toBe('highpass')
  })

  it.each([
    { mains: 50, humDb: -10 },
    { mains: 60, humDb: -12 }, // louder than this, D3 reads an octave low
  ])('leaves a pluck readable over $mains Hz mains hum at $humDb dB', async ({ mains, humDb }) => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    const samples = 16384 // the filter settles in the first half, the newest 8192 are read
    const humLevel = 10 ** (humDb / 20)
    const hum = makeTone(mains, samples, 44100, HUM)
    const strings = [82.41, 110, 146.83, 196, 246.94, 261.63, 329.63, 392, 440]
    const wrong = strings.flatMap((freq) => {
      const heard = makeTone(freq, samples, 44100, PLUCK).map((v, i) => v + humLevel * hum[i])
      const read = detectPitchYIN(analysed(heard), 44100)
      return read !== null && Math.abs(centDeviation(read, freq)) < 10 ? [] : [`${freq}: ${read}`]
    })
    expect(wrong).toEqual([])
  })

  it('leaves a low E2 readable in noise, not filtered away with the hum', async () => {
    const { result } = renderHook(() => useAudioAnalyzer())
    await act(async () => {
      await result.current.start()
    })
    const noise = makeNoise(16384, RMS_LEVEL * 10 ** (-20 / 20), 1)
    const heard = makeTone(82.41, 16384, 44100).map((v, i) => v + noise[i])
    const read = detectPitchYIN(analysed(heard), 44100)
    expect(Math.abs(centDeviation(read!, 82.41))).toBeLessThan(10)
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
    expect(result.current.sampleRate).toBeNull()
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
  it.each([30, 60, 90, 120, 144])(
    'samples 20-30 times a second on a %i Hz screen',
    async (screenHz) => {
      const frames = queueFrames()
      const { result } = renderHook(() => useAudioAnalyzer())
      await act(async () => {
        await result.current.start()
      })
      const buffers = new Set<Float32Array>()
      for (let frame = 0; frame < screenHz; frame++) {
        act(() => frames.run((frame * 1000) / screenHz))
        buffers.add(result.current.timeDomainData!)
      }
      expect(buffers.size).toBeGreaterThanOrEqual(20)
      expect(buffers.size).toBeLessThanOrEqual(31)
    },
  )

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
