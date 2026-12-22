import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AudioAnalyzerState } from '@/hooks/useAudioAnalyzer'
import type { MetronomeState } from '@/hooks/useMetronome'

let mockAnalyzer: AudioAnalyzerState
let mockMetronome: MetronomeState
let mockDetectedFreq: number | null = null
let mockClosestNote: string | null = null
let mockCentsValue: number | null = null

vi.mock('@/hooks/useAudioAnalyzer', () => ({
  useAudioAnalyzer: () => mockAnalyzer,
}))

vi.mock('@/hooks/useMetronome', () => ({
  useMetronome: () => mockMetronome,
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
    mockMetronome = {
      isPlaying: false,
      bpm: 120,
      beatsPerMeasure: 4,
      currentBeat: 0,
      setBpm: vi.fn(),
      setBeatsPerMeasure: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      tapTempo: vi.fn(),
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

  it('shows no header stop buttons while nothing is running', () => {
    render(<TunerApp />)
    expect(screen.queryByRole('button', { name: /— stop$/ })).not.toBeInTheDocument()
  })

  it('offers a header stop for a playing metronome beside the live microphone one', async () => {
    mockAnalyzer = { ...mockAnalyzer, isRunning: true }
    mockMetronome = { ...mockMetronome, isPlaying: true, bpm: 96 }
    const user = userEvent.setup()
    render(<TunerApp />)

    expect(screen.getByRole('button', { name: 'Live microphone — stop' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Metronome at 96 BPM — stop' }))
    expect(mockMetronome.stop).toHaveBeenCalledOnce()
    expect(mockAnalyzer.stop).not.toHaveBeenCalled()
  })

  // The button that was pressed disappears, which would drop focus to the body.
  it('keeps keyboard focus in the header after a header stop', async () => {
    mockAnalyzer = { ...mockAnalyzer, isRunning: true }
    mockMetronome = { ...mockMetronome, isPlaying: true }
    const user = userEvent.setup()
    render(<TunerApp />)

    await user.click(screen.getByRole('button', { name: 'Metronome at 120 BPM — stop' }))
    expect(screen.getByRole('tab', { name: 'Tuner' })).toHaveFocus()
    await user.click(screen.getByRole('tab', { name: 'Duel' }))
    await user.click(screen.getByRole('button', { name: 'Live microphone — stop' }))
    expect(screen.getByRole('tab', { name: 'Duel' })).toHaveFocus()
  })

  describe('spoken tuning results', () => {
    const FRAME_MS = 100
    const STEADY_MS = 1000

    beforeEach(() => {
      vi.useFakeTimers()
      mockAnalyzer = { ...mockAnalyzer, isRunning: true }
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    // Feeds a steady run of readings, as the microphone does, and returns each text the live
    // region changed to along the way.
    function play(
      rerender: (ui: React.ReactElement) => void,
      cents: (frame: number) => number | null,
      durationMs: number,
    ): string[] {
      const spoken: string[] = []
      let last = screen.getByRole('status').textContent ?? ''
      for (let frame = 0; frame * FRAME_MS < durationMs; frame++) {
        mockCentsValue = cents(frame)
        rerender(<TunerApp />)
        act(() => vi.advanceTimersByTime(FRAME_MS))
        const text = screen.getByRole('status').textContent ?? ''
        if (text !== last) spoken.push(text)
        last = text
      }
      return spoken
    }

    it('has an empty polite live region before anything is heard', () => {
      render(<TunerApp />)
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    })

    it('speaks each settled tuning result once, however many readings arrive', () => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)

      expect(play(rerender, (f) => -20 - (f % 3), STEADY_MS)).toEqual(['A2: Tune up'])
      expect(play(rerender, (f) => (f % 3) - 1, STEADY_MS)).toEqual(['A2: Tuned'])
      expect(play(rerender, () => 12, STEADY_MS)).toEqual(['A2: Tune down'])
    })

    it('stays quiet while the result keeps changing', () => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      expect(play(rerender, (f) => (f % 4 < 2 ? -20 : 0), STEADY_MS)).toEqual([])
    })

    it.each([1, -1])('speaks a pitch hovering on the edge of in tune, once (side %i)', (side) => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      const awayFromTune = side > 0 ? 'Tune down' : 'Tune up'

      expect(play(rerender, (f) => side * (f % 2 ? 6 : 4), STEADY_MS)).toEqual(['A2: Tuned'])
      // The status on screen still follows every reading.
      expect(screen.getByText(awayFromTune)).toBeInTheDocument()

      expect(play(rerender, () => side * 12, STEADY_MS)).toEqual([`A2: ${awayFromTune}`])
      // Coming back from out of tune, the usual 5 cents applies again.
      expect(play(rerender, () => side * 6, STEADY_MS)).toEqual([])
    })

    it('speaks the same result again after the string is replayed', () => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      play(rerender, () => -20, STEADY_MS)

      mockDetectedFreq = null
      expect(play(rerender, () => null, STEADY_MS)).toEqual([''])
      mockDetectedFreq = 110
      expect(play(rerender, () => -20, STEADY_MS)).toEqual(['A2: Tune up'])
    })

    it('speaks the note on the Note Detector tab, sharps in words', () => {
      const { rerender } = render(<TunerApp />)
      const tab = screen.getByRole('tab', { name: /note/i })
      fireEvent.mouseDown(tab)
      expect(tab).toHaveAttribute('aria-selected', 'true')

      mockDetectedFreq = 277.2
      mockClosestNote = 'C#4'
      expect(play(rerender, () => 0, STEADY_MS)).toEqual(['C sharp 4'])
      mockClosestNote = 'A4'
      expect(play(rerender, () => 0, STEADY_MS)).toEqual(['A4'])
    })

    it('says nothing on tabs that show no reading', () => {
      mockDetectedFreq = 110
      mockClosestNote = 'A2'
      const { rerender } = render(<TunerApp />)
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Metronome' }))
      expect(play(rerender, () => 0, STEADY_MS)).toEqual([])
    })
  })
})
