'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { resumeContext } from '@/lib/audio/click'

export type AudioAnalyzerError = 'denied' | 'no-input' | 'busy' | 'unsupported' | 'suspended' | null

export interface AudioAnalyzerState {
  /** The newest samples; null when stopped, and while the browser has the audio suspended. */
  readonly timeDomainData: Float32Array | null
  /** When they were read, in ms. */
  readonly sampledAt: DOMHighResTimeStamp
  /** Whether the microphone is open, even if no samples arrive. */
  readonly isRunning: boolean
  readonly error: AudioAnalyzerError
  readonly start: () => Promise<void>
  readonly stop: () => void
}

const FFT_SIZE = 8192
const RESUME_INTERVAL_MS = 100

export function useAudioAnalyzer(): AudioAnalyzerState {
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<AudioAnalyzerError>(null)
  const [timeDomainData, setTimeDomainData] = useState<Float32Array | null>(null)
  const [sampledAt, setSampledAt] = useState<DOMHighResTimeStamp>(0)

  // Identifies the start() that owns the microphone; null when stopped. Set before the
  // permission prompt, so a second start() is ignored and a stop() can disown the first.
  const attemptRef = useRef<symbol | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const lastResumeRef = useRef(-Infinity)

  const loop = useCallback(function loop(now: DOMHighResTimeStamp): void {
    const context = contextRef.current
    const analyser = analyserRef.current
    if (!context || !analyser) return
    rafRef.current = requestAnimationFrame(loop)
    // A phone call, Siri or another app can take the audio away, and the analyser then keeps
    // returning its last samples. Browsers don't all give it back unasked, so keep asking,
    // but not on every frame.
    if (context.state !== 'running') {
      if (now - lastResumeRef.current >= RESUME_INTERVAL_MS) {
        lastResumeRef.current = now
        resumeContext(context)
      }
      setTimeDomainData(null)
      return
    }
    const samples = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(samples)
    setTimeDomainData(samples)
    setSampledAt(now)
  }, [])

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    attemptRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    contextRef.current?.close()
    contextRef.current = null
    analyserRef.current = null
    streamRef.current = null
    setIsRunning(false)
    setTimeDomainData(null)
  }, [])

  const start = useCallback(async () => {
    if (attemptRef.current !== null) return
    setError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('unsupported')
      return
    }
    const attempt = Symbol('microphone')
    attemptRef.current = attempt
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      })
      if (attemptRef.current !== attempt) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      streamRef.current = stream
      // Unplugged or permission withdrawn. Our own track.stop() doesn't fire this.
      stream.getTracks().forEach((t) =>
        t.addEventListener('ended', () => {
          stop()
          setError('no-input')
        }),
      )

      const context = new AudioContext({ sampleRate: 44100 })
      contextRef.current = context

      const analyser = context.createAnalyser()
      analyser.fftSize = FFT_SIZE
      analyserRef.current = analyser

      const source = context.createMediaStreamSource(stream)
      source.connect(analyser)

      setIsRunning(true)
      rafRef.current = requestAnimationFrame(loop)

      // Last, because it may never settle, and by now Stop is on screen.
      // The loop asks too, so a failure here no longer matters once the audio is running.
      if (context.state !== 'running') {
        await context.resume().catch((err: unknown) => {
          if (context.state !== 'running') throw err
        })
      }
    } catch (err) {
      if (attemptRef.current !== attempt) return
      stop()
      const name = err instanceof DOMException ? err.name : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setError('denied')
      } else if (name === 'NotFoundError') {
        setError('no-input')
      } else if (name === 'NotReadableError') {
        setError('busy')
      } else {
        setError('suspended')
      }
    }
  }, [loop, stop])

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current)
          rafRef.current = null
        }
      } else if (isRunning && rafRef.current === null) {
        rafRef.current = requestAnimationFrame(loop)
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [isRunning, loop])

  useEffect(() => () => stop(), [stop])

  return { timeDomainData, sampledAt, isRunning, error, start, stop }
}
