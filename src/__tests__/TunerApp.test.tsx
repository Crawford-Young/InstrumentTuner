import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AudioAnalyzerState } from '@/hooks/useAudioAnalyzer'

let mockAnalyzer: AudioAnalyzerState
let mockDetectedFreq: number | null = null
let mockClosestNote: string | null = null
let mockCentsValue: number | null = null

vi.mock('@/hooks/useAudioAnalyzer', () => ({
  useAudioAnalyzer: () => mockAnalyzer,
}))

vi.mock('@/hooks/usePitchDetector', () => ({
  usePitchDetector: () => ({
    detectedFreq: mockDetectedFreq,
    closestNote: mockClosestNote,
    centsDeviation: () => mockCentsValue,
  }),
}))

import { TunerApp } from '@/app/_components/TunerApp'

describe('TunerApp', () => {
  beforeEach(() => {
    mockAnalyzer = {
      frequencyData: null,
      timeDomainData: null,
      isRunning: false,
      error: null,
      start: vi.fn(),
      stop: vi.fn(),
    }
    mockDetectedFreq = null
    mockClosestNote = null
    mockCentsValue = null
  })

  it('renders header navigation with wordmark, compact tabs, Guides link, and ThemeToggle', () => {
    render(<TunerApp />)
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
    expect(screen.getByText("Cy's Music")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Toggle color theme' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Guides' })[0]).toHaveAttribute('href', '/guides')
  })

  it('shows active mic pill when listening and stops on click', async () => {
    mockAnalyzer = { ...mockAnalyzer, isRunning: true }
    const user = userEvent.setup()
    render(<TunerApp />)

    const pill = screen.getByRole('button', { name: 'Live microphone — stop' })
    expect(pill).toBeInTheDocument()
    await user.click(pill)
    expect(mockAnalyzer.stop).toHaveBeenCalledOnce()
  })

  it('displays signed numeric cents pill for 0, positive, and negative cents', () => {
    mockDetectedFreq = 82.41
    mockCentsValue = 0
    const { rerender } = render(<TunerApp />)
    expect(screen.getByText('0¢ · Tuned')).toBeInTheDocument()

    mockCentsValue = 4.2
    rerender(<TunerApp />)
    expect(screen.getByText('+4¢')).toBeInTheDocument()

    mockCentsValue = -4.2
    rerender(<TunerApp />)
    expect(screen.getByText('-4¢')).toBeInTheDocument()
  })

  it('renders shared MicErrorAlert across Tuner and Note Detector tabs', async () => {
    mockAnalyzer = { ...mockAnalyzer, error: 'busy' }
    const user = userEvent.setup()
    render(<TunerApp />)

    expect(screen.getByRole('alert')).toHaveTextContent(/busy in another app/i)
    await user.click(screen.getByRole('tab', { name: /note/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(/busy in another app/i)
  })
})
