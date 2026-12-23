import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { INSTRUMENT_GROUPS } from '@/lib/instruments'
import type { AudioAnalyzerState } from '@/hooks/useAudioAnalyzer'
import type { MetronomeState } from '@/hooks/useMetronome'

let mockAnalyzer: AudioAnalyzerState
let mockMetronome: MetronomeState
let mockDetectedFreq: number | null = null
let mockClosestNote: string | null = null
let mockClosestPitch: number | null = null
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
    closestPitch: mockClosestPitch,
    centsDeviation: () => mockCentsValue,
  }),
}))

import { TunerApp } from '@/app/_components/TunerApp'

describe('TunerApp', () => {
  beforeEach(() => {
    mockAnalyzer = {
      timeDomainData: null,
      sampleRate: null,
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
    mockClosestPitch = null
    mockCentsValue = null
  })

  function pickInstrument(name: string): void {
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Instrument' }), { key: 'Enter' })
    fireEvent.keyDown(screen.getByRole('option', { name }), { key: 'Enter' })
  }

  describe('Tab brings the control it moves to into view', () => {
    // The setup's stubs, which only record their calls.
    const nextFrame = (): void =>
      vi.mocked(requestAnimationFrame).mock.calls.forEach(([callback]) => callback(0))
    const scrolled = (): readonly unknown[] =>
      vi.mocked(Element.prototype.scrollIntoView).mock.contexts

    it('from another control', async () => {
      render(<TunerApp />)
      const tab = screen.getByRole('tab', { name: 'Tuner' })
      tab.focus()
      await userEvent.tab()
      nextFrame()
      expect(tab).not.toHaveFocus()
      expect(scrolled()).toEqual([document.activeElement])
    })

    it('when nothing had focus', async () => {
      render(<TunerApp />)
      expect(document.body).toHaveFocus()
      await userEvent.tab()
      nextFrame()
      expect(document.body).not.toHaveFocus()
      expect(scrolled()).toEqual([document.activeElement])
    })

    it('but not when focus stays, as when Alt+Tab leaves for another window', () => {
      render(<TunerApp />)
      const tab = screen.getByRole('tab', { name: 'Tuner' })
      tab.focus()
      fireEvent.keyDown(tab, { key: 'Tab', altKey: true })
      nextFrame()
      expect(scrolled()).toEqual([])
    })

    it('nor when focus leaves the tools', () => {
      render(
        <>
          <TunerApp />
          <button>After</button>
        </>,
      )
      const tab = screen.getByRole('tab', { name: 'Tuner' })
      tab.focus()
      fireEvent.keyDown(tab, { key: 'Tab' })
      screen.getByRole('button', { name: 'After' }).focus()
      nextFrame()
      expect(scrolled()).toEqual([])
    })

    it('nor for another key', () => {
      render(<TunerApp />)
      const tab = screen.getByRole('tab', { name: 'Tuner' })
      tab.focus()
      fireEvent.keyDown(tab, { key: 'a' })
      screen.getByRole('button', { name: 'Toggle color theme' }).focus()
      nextFrame()
      expect(scrolled()).toEqual([])
    })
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

  // The gauge, the word and the number must never contradict each other.
  it.each([
    [5.3, '+5¢', 'Tuned'],
    [-5.3, '-5¢', 'Tuned'],
    [5.6, '+6¢', 'Tune down'],
    [-5.6, '-6¢', 'Tune up'],
  ])('at %f cents shows %s and "%s"', (cents, pill, status) => {
    mockDetectedFreq = 110
    mockCentsValue = cents
    render(<TunerApp />)
    expect(screen.getByText(pill)).toBeInTheDocument()
    expect(screen.getByText(status)).toBeInTheDocument()
    const needle = screen.getByRole('img', { name: /^Tuner gauge/ }).querySelector('line')!
    expect(needle.getAttribute('class')!.includes('accent')).toBe(status === 'Tuned')
  })

  it('calls no tuning chromatic', () => {
    render(<TunerApp />)
    expect(screen.getByRole('heading', { name: 'Instrument Tuner' })).toBeInTheDocument()
    expect(screen.queryByText(/chromatic/i)).not.toBeInTheDocument()
  })

  describe('picking a tuning', () => {
    it('names each group of tunings in the open list', () => {
      render(<TunerApp />)
      fireEvent.keyDown(screen.getByRole('combobox', { name: 'Instrument' }), { key: 'Enter' })
      const list = within(screen.getByRole('listbox'))
      for (const { name, instruments } of INSTRUMENT_GROUPS) {
        const group = within(list.getByRole('group', { name }))
        expect(group.getAllByRole('option').map((option) => option.textContent)).toEqual(
          instruments.map((instrument) => instrument.name),
        )
      }
    })

    it('targets the strings of an alternate tuning', () => {
      mockDetectedFreq = 73.6
      mockCentsValue = 4
      render(<TunerApp />)
      expect(screen.getByText('Target E2 · 82.4 Hz')).toBeInTheDocument()

      pickInstrument('Drop D')
      expect(screen.getByRole('combobox')).toHaveTextContent('Drop D')
      expect(screen.getByText('Target D2 · 73.4 Hz')).toBeInTheDocument()
    })

    it('clears a locked string', () => {
      render(<TunerApp />)
      fireEvent.click(screen.getByRole('button', { name: 'E2' }))
      expect(screen.getByText('Target E2 · 82.4 Hz')).toBeInTheDocument()

      pickInstrument('DADGAD')
      expect(screen.getByText('Target —')).toBeInTheDocument()
      expect(screen.queryByRole('button', { pressed: true })).not.toBeInTheDocument()
    })

    it('targets the nearest note in Chromatic, with no strings to pick', () => {
      const { rerender } = render(<TunerApp />)
      pickInstrument('Chromatic')
      expect(screen.queryByRole('group', { name: 'String selector' })).not.toBeInTheDocument()
      expect(screen.getByText('Target —')).toBeInTheDocument()

      mockDetectedFreq = 208.9
      mockClosestNote = 'G#3'
      mockClosestPitch = 207.652
      mockCentsValue = 10.4
      rerender(<TunerApp />)
      expect(screen.getByText('G#3')).toBeInTheDocument()
      expect(screen.getByText('Target G#3 · 207.7 Hz')).toBeInTheDocument()
      expect(screen.getByText('+10¢')).toBeInTheDocument()
      expect(screen.getByText('Tune down')).toBeInTheDocument()
    })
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
      const region = screen.getByRole('status')
      let last = region.textContent ?? ''
      for (let frame = 0; frame * FRAME_MS < durationMs; frame++) {
        mockCentsValue = cents(frame)
        rerender(<TunerApp />)
        act(() => vi.advanceTimersByTime(FRAME_MS))
        const text = region.textContent ?? ''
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

    it('speaks a string that overshoots and rests just outside in tune', () => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      expect(play(rerender, () => -20, STEADY_MS)).toEqual(['A2: Tune up'])
      play(rerender, () => 0, 3 * FRAME_MS)
      expect(play(rerender, () => 7, 2 * STEADY_MS)).toEqual(['A2: Tune down'])
    })

    it('stops holding on to "Tuned" once the string has drifted away', () => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      expect(play(rerender, () => 0, STEADY_MS)).toEqual(['A2: Tuned'])
      // Up, back through in tune, and to rest just outside it.
      play(rerender, (f) => [20, 20, 3][f], 3 * FRAME_MS)
      expect(play(rerender, () => 7, 2 * STEADY_MS)).toEqual(['A2: Tune down'])
    })

    it.each([
      [5, 'A2: Tuned'],
      [6, 'A2: Tune down'],
      [-5, 'A2: Tuned'],
      [-6, 'A2: Tune up'],
    ])('first speaks %i cents as "%s"', (cents, message) => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      expect(play(rerender, () => cents, STEADY_MS)).toEqual([message])
    })

    // 0.9 s: long enough to speak a result, too short for the limit to lapse by itself.
    it.each([1, -1])('keeps a tuned string tuned up to 8 cents, not 9 (side %i)', (side) => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      expect(play(rerender, () => 0, STEADY_MS)).toEqual(['A2: Tuned'])
      expect(play(rerender, () => side * 8, 900)).toEqual([])
      play(rerender, () => 0, STEADY_MS)
      expect(play(rerender, () => side * 9, 900)).toEqual([
        side > 0 ? 'A2: Tune down' : 'A2: Tune up',
      ])
    })

    // Whatever was said on the way past, speech ends up agreeing with the screen.
    it.each([10, 15, 20, 30])(
      'corrects itself after a rise at %i cents a second that rests at +7',
      (centsPerSecond) => {
        mockDetectedFreq = 110
        const { rerender } = render(<TunerApp />)
        const cents = (frame: number): number =>
          Math.min(-30 + (centsPerSecond * frame * FRAME_MS) / 1000, 7)
        const riseMs = (37 / centsPerSecond) * 1000
        const spoken = play(rerender, cents, riseMs + 3 * STEADY_MS)
        expect(screen.getByText('Tune down')).toBeInTheDocument()
        expect(spoken.at(-1)).toBe('A2: Tune down')
        expect(new Set(spoken).size).toBe(spoken.length)
      },
    )

    it.each([600, 700])('corrects itself after %i ms in tune, then +7', (inTuneMs) => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      const spoken = [
        ...play(rerender, () => 0, inTuneMs),
        ...play(rerender, () => 7, 3 * STEADY_MS),
      ]
      expect(spoken.at(-1)).toBe('A2: Tune down')
      expect(new Set(spoken).size).toBe(spoken.length)
    })

    it('corrects a spoken "Tuned" 1.8 s after the string leaves the zone, not before', () => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      expect(play(rerender, () => 0, STEADY_MS)).toEqual(['A2: Tuned'])
      expect(play(rerender, () => 7, 1700)).toEqual([])
      expect(play(rerender, () => 7, 200)).toEqual(['A2: Tune down'])
    })

    it.each([
      ['swinging either side of it', (f: number) => (f % 2 ? 6 : 4)],
      ['wandering 3.5 to 7.5', (f: number) => 5.5 + 2 * Math.sin(f * f)],
      ['back in tune only every 1.5 s', (f: number) => (f % 15 < 14 && f >= 10 ? 7 : 4)],
    ])(
      'does not chatter around 5 cents, %s',
      (_, cents) => {
        mockDetectedFreq = 110
        const { rerender } = render(<TunerApp />)
        expect(play(rerender, cents, 8 * STEADY_MS)).toEqual(['A2: Tuned'])
      },
      20_000,
    )

    it('does not take the last string for this one when a new string passes in tune', () => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      expect(play(rerender, () => 0, STEADY_MS)).toEqual(['A2: Tuned'])
      mockDetectedFreq = 146.83
      play(rerender, () => 0, 3 * FRAME_MS)
      expect(play(rerender, () => 7, 2 * STEADY_MS)).toEqual(['D3: Tune down'])
    })

    it('does not carry the wider limit over to another string', () => {
      mockDetectedFreq = 110
      const { rerender } = render(<TunerApp />)
      expect(play(rerender, () => 0, STEADY_MS)).toEqual(['A2: Tuned'])
      mockDetectedFreq = 147.4
      expect(play(rerender, () => 7, STEADY_MS)).toEqual(['D3: Tune down'])
    })

    it('speaks after 800 ms, not before', () => {
      mockDetectedFreq = 110
      mockCentsValue = 0
      render(<TunerApp />)
      act(() => vi.advanceTimersByTime(799))
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
      act(() => vi.advanceTimersByTime(1))
      expect(screen.getByRole('status')).toHaveTextContent('A2: Tuned')
    })

    it('speaks the nearest note in Chromatic, and holds it the same way', () => {
      const { rerender } = render(<TunerApp />)
      pickInstrument('Chromatic')
      mockDetectedFreq = 277.2
      mockClosestNote = 'C#4'
      mockClosestPitch = 277.183
      expect(play(rerender, () => 0, STEADY_MS)).toEqual(['C sharp 4: Tuned'])
      expect(play(rerender, () => 7, STEADY_MS)).toEqual([])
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
