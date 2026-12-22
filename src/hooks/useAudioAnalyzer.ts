'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type AudioAnalyzerError = 'denied' | 'no-input' | 'busy' | 'unsupported' | 'suspended' | null

export interface AudioAnalyzerState {
  readonly frequencyData: Float32Array | null
  readonly timeDomainData: Float32Array | null
  readonly isRunning: boolean
  readonly error: AudioAnalyzerError
  readonly start: () => Promise<void>
  readonly stop: () => void
}

const FFT_SIZE = 8192

export function useAudioAnalyzer(): AudioAnalyzerState {
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<AudioAnalyzerError>(null)
  const [frequencyData, setFrequencyData] = useState<Float32Array | null>(null)
  const [timeDomainData, setTimeDomainData] = useState<Float32Array | null>(null)

  const contextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const freqArrayRef = useRef<Float32Array<ArrayBuffer> | null>(null)
  const timeArrayRef = useRef<Float32Array<ArrayBuffer> | null>(null)

  const loop = useCallback(function loop(): void {
    if (!analyserRef.current || !freqArrayRef.current || !timeArrayRef.current) return
    analyserRef.current.getFloatFrequencyData(freqArrayRef.current)
    analyserRef.current.getFloatTimeDomainData(timeArrayRef.current)
    setFrequencyData(new Float32Array(freqArrayRef.current))
    setTimeDomainData(new Float32Array(timeArrayRef.current))
    rafRef.current = requestAnimationFrame(loop)
  }, [])

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    streamRef.current?.getTracks().forEach((t) => t.stop())
    contextRef.current?.close()
    contextRef.current = null
    analyserRef.current = null
    streamRef.current = null
    setIsRunning(false)
    setFrequencyData(null)
    setTimeDomainData(null)
  }, [])

  const start = useCallback(async () => {
    if (contextRef.current !== null) return
    setError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('unsupported')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      })
      streamRef.current = stream

      const context = new AudioContext({ sampleRate: 44100 })
      contextRef.current = context

      if (context.state === 'suspended') {
        await context.resume()
      }

      const analyser = context.createAnalyser()
      analyser.fftSize = FFT_SIZE
      analyserRef.current = analyser

      const source = context.createMediaStreamSource(stream)
      source.connect(analyser)

      freqArrayRef.current = new Float32Array(analyser.frequencyBinCount)
      timeArrayRef.current = new Float32Array(analyser.fftSize)
      setIsRunning(true)
      rafRef.current = requestAnimationFrame(loop)
    } catch (err) {
      contextRef.current?.close()
      contextRef.current = null
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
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
  }, [loop])

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current)
          rafRef.current = null
        }
      } else if (isRunning) {
        rafRef.current = requestAnimationFrame(loop)
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [isRunning, loop])

  useEffect(() => () => stop(), [stop])

  return { frequencyData, timeDomainData, isRunning, error, start, stop }
}
