'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useAudioAnalyzer } from '@/hooks/useAudioAnalyzer'
import { usePitchDetector } from '@/hooks/usePitchDetector'
import { useMetronome } from '@/hooks/useMetronome'
import { TunerGauge } from '@/components/TunerGauge'
import { StringSelector } from '@/components/StringSelector'
import { MetronomeBeat } from '@/components/MetronomeBeat'
import { DuelPanel } from '@/components/duel/DuelPanel'
import { INSTRUMENTS, detectClosestString, type Instrument } from '@/lib/instruments'
import { ACCENT_TEXT } from '@/lib/accent-text'
import {
  Button,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Alert,
  AlertDescription,
} from '@/lib/ui'

type Mode = 'tuner' | 'note-detector' | 'metronome' | 'duel'

// Destructive-alert contrast (#51). The shared Alert tints the box with
// bg-destructive/10, so the zinc-500 muted-foreground body read 4.13:1 and the
// Retry link (text-primary) 2.17:1 in light. Light-only overrides (dark already
// passes): zinc-600 body and red-700 link, both >= 4.5:1 on the tint. The link
// is underlined at rest (#55): against the body it differs by hue alone, which
// fails WCAG 1.4.1.
const ALERT_TEXT = 'text-zinc-600 dark:text-muted-foreground'
const ALERT_LINK = 'h-auto p-0 text-red-700 underline dark:text-primary'

const MAX_NEEDLE_CENTS = 50
const BEATS_OPTIONS = [2, 3, 4] as const

function getTuneStatus(cents: number | null): string | null {
  if (cents === null) return null
  if (Math.abs(cents) <= 5) return 'Tuned'
  return cents < 0 ? 'Tune up' : 'Tune down'
}

interface TunerAppProps {
  // Server-rendered content shown below the tool (the homepage intro).
  readonly children?: React.ReactNode
}

export function TunerApp({ children }: TunerAppProps): React.ReactNode {
  const [mode, setMode] = useState<Mode>('tuner')
  const [selectedInstrument, setSelectedInstrument] = useState<Instrument>(INSTRUMENTS[0])
  const [lockedStringIndex, setLockedStringIndex] = useState<number | null>(null)

  const { timeDomainData, isRunning, error, start, stop } = useAudioAnalyzer()
  const { detectedFreq, closestNote, centsDeviation } = usePitchDetector(timeDomainData)
  const metronome = useMetronome()

  const autoDetectedString =
    detectedFreq !== null ? detectClosestString(detectedFreq, selectedInstrument) : null
  const autoDetectedIndex =
    autoDetectedString !== null ? selectedInstrument.strings.indexOf(autoDetectedString) : null

  const activeString =
    lockedStringIndex !== null ? selectedInstrument.strings[lockedStringIndex] : autoDetectedString

  const rawCents = activeString !== null ? centsDeviation(activeString.frequency) : null
  const clampedCents =
    rawCents !== null ? Math.max(-MAX_NEEDLE_CENTS, Math.min(MAX_NEEDLE_CENTS, rawCents)) : null

  const tuneStatus = getTuneStatus(rawCents)

  const handleInstrumentChange = (id: string) => {
    const instrument = INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0]
    setSelectedInstrument(instrument)
    setLockedStringIndex(null)
  }

  // Trigger class shared across all four tabs
  // Inactive pills sit on bg-muted, where the light muted-foreground token reads
  // 4.39:1 (#40); zinc-600 clears AA. Dark keeps the token (6.9:1 on bg-muted).
  const triggerCls =
    'flex-1 rounded-md px-1 text-sm font-medium transition-all sm:px-4 data-[state=inactive]:text-zinc-600 dark:data-[state=inactive]:text-muted-foreground'

  return (
    <main className="relative flex min-h-screen flex-col bg-background">
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'radial-gradient(ellipse 80% 40% at 50% 0%, rgb(16 185 129 / 0.06) 0%, transparent 60%)',
        }}
      />

      <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)} className="flex flex-1 flex-col">
        {/* Pill nav — spans full header width, no max-w constraint */}
        <div className="sticky top-0 z-10 border-b border-border/40 bg-background/80 px-4 py-3 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            {/*
              TabsList pills variant uses inline-flex which shrinks to content.
              style={{ display: 'flex' }} overrides inline-flex so the list
              fills its parent and flex-1 on triggers distributes space evenly.
              The wrapper's flex-1 (not w-full) leaves room for the Guides link.
            */}
            <TabsList variant="pills" className="flex-1" style={{ display: 'flex' }}>
              <TabsTrigger value="tuner" variant="pills" className={triggerCls}>
                Tuner
              </TabsTrigger>
              <TabsTrigger value="note-detector" variant="pills" className={triggerCls}>
                <span className="sm:hidden">Notes</span>
                <span className="hidden sm:inline">Note Detector</span>
              </TabsTrigger>
              <TabsTrigger value="metronome" variant="pills" className={triggerCls}>
                Metronome
              </TabsTrigger>
              <TabsTrigger value="duel" variant="pills" className={triggerCls}>
                Duel
              </TabsTrigger>
            </TabsList>
            <Link
              href="/guides"
              className="shrink-0 text-sm text-muted-foreground underline underline-offset-4"
            >
              Guides
            </Link>
          </div>
        </div>

        {/* Tuner */}
        <TabsContent value="tuner" className="flex-1 mt-0">
          <div className="flex min-h-[calc(100vh-57px)] flex-col items-center justify-center px-6 py-8">
            <div className="flex w-full max-w-sm flex-col items-center gap-4">
              <div className="flex flex-col items-center gap-1">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">
                  Instrument Tuner
                </h1>
                <p className="font-mono text-[10px] tracking-[0.25em] uppercase text-muted-foreground">
                  Chromatic · Real-time
                </p>
              </div>

              <Select value={selectedInstrument.id} onValueChange={handleInstrumentChange}>
                <SelectTrigger className="w-36" aria-label="Instrument">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INSTRUMENTS.map((instrument) => (
                    <SelectItem key={instrument.id} value={instrument.id}>
                      {instrument.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <TunerGauge cents={clampedCents} />

              <p
                className={`font-mono text-xl font-semibold tracking-widest ${
                  tuneStatus === 'Tuned' ? ACCENT_TEXT : 'text-foreground/70'
                }`}
              >
                {tuneStatus ?? '—'}
              </p>

              <StringSelector
                strings={selectedInstrument.strings}
                autoDetectedIndex={autoDetectedIndex}
                lockedIndex={lockedStringIndex}
                onSelect={setLockedStringIndex}
              />

              <div className="flex flex-col items-center gap-0.5">
                <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  Target{' '}
                  {activeString
                    ? `${activeString.name} · ${activeString.frequency.toFixed(1)} Hz`
                    : '—'}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  Detected {detectedFreq ? `${detectedFreq.toFixed(1)} Hz` : '—'}
                </p>
              </div>

              {error && (
                <Alert variant="destructive" className="w-full">
                  <AlertDescription className={ALERT_TEXT}>
                    {error === 'permission-denied' && (
                      <>
                        Microphone access denied.{' '}
                        <Button variant="link" size="sm" className={ALERT_LINK} onClick={start}>
                          Retry
                        </Button>
                      </>
                    )}
                    {error === 'suspended' && 'Audio context suspended. Click Start to activate.'}
                    {error === 'no-input' && 'No audio input detected.'}
                  </AlertDescription>
                </Alert>
              )}

              <Button
                onClick={isRunning ? stop : start}
                variant={isRunning ? 'destructive' : 'default'}
                size="lg"
                className="w-32 rounded-full font-mono text-xs tracking-widest uppercase"
                aria-label={isRunning ? 'Stop microphone' : 'Start microphone'}
              >
                {isRunning ? 'Stop' : 'Start'}
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* Note Detector */}
        <TabsContent value="note-detector" className="flex-1 mt-0">
          <div className="flex min-h-[calc(100vh-57px)] flex-col items-center justify-center px-6 py-8">
            <div className="flex w-full max-w-sm flex-col items-center gap-4">
              <div className="flex flex-col items-center gap-1">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">
                  Note Detector
                </h1>
                <p className="font-mono text-[10px] tracking-[0.25em] uppercase text-muted-foreground">
                  Chromatic · Real-time
                </p>
              </div>

              <div className="flex flex-col items-center gap-2">
                <p
                  className={`text-[96px] font-bold leading-none tracking-tight tabular-nums transition-colors ${
                    closestNote ? 'text-foreground' : 'text-foreground/15'
                  }`}
                >
                  {closestNote ?? '—'}
                </p>
                <p className="font-mono text-2xl tabular-nums text-muted-foreground">
                  {detectedFreq !== null ? `${detectedFreq.toFixed(1)} Hz` : '— Hz'}
                </p>
                {!closestNote && (
                  <p className="font-mono text-xs tracking-widest uppercase text-muted-foreground">
                    Awaiting signal
                  </p>
                )}
              </div>

              {error && (
                <Alert variant="destructive" className="w-full">
                  <AlertDescription className={ALERT_TEXT}>
                    {error === 'permission-denied' && (
                      <>
                        Microphone access denied.{' '}
                        <Button variant="link" size="sm" className={ALERT_LINK} onClick={start}>
                          Retry
                        </Button>
                      </>
                    )}
                    {error === 'suspended' && 'Audio context suspended. Click Start to activate.'}
                    {error === 'no-input' && 'No audio input detected.'}
                  </AlertDescription>
                </Alert>
              )}

              <Button
                onClick={isRunning ? stop : start}
                variant={isRunning ? 'destructive' : 'default'}
                size="lg"
                className="w-32 rounded-full font-mono text-xs tracking-widest uppercase"
                aria-label={isRunning ? 'Stop microphone' : 'Start microphone'}
              >
                {isRunning ? 'Stop' : 'Start'}
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* Metronome */}
        <TabsContent value="metronome" className="flex-1 mt-0">
          <div className="flex min-h-[calc(100vh-57px)] flex-col items-center justify-center px-6 py-8">
            <div className="flex w-full max-w-sm flex-col items-center gap-6">
              <div className="flex flex-col items-center gap-1">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Metronome</h1>
                <p className="font-mono text-[10px] tracking-[0.25em] uppercase text-muted-foreground">
                  Precision · Real-time
                </p>
              </div>

              {/* BPM display */}
              <p className="font-mono text-7xl font-bold tabular-nums tracking-tight text-foreground">
                {metronome.bpm}
              </p>
              <p className="font-mono text-xs tracking-widest uppercase text-muted-foreground">
                BPM
              </p>

              {/* Beat dots */}
              <MetronomeBeat
                currentBeat={metronome.currentBeat}
                beatsPerMeasure={metronome.beatsPerMeasure}
                isPlaying={metronome.isPlaying}
              />

              {/* BPM slider */}
              <div className="w-full">
                <input
                  type="range"
                  min={40}
                  max={240}
                  value={metronome.bpm}
                  onChange={(e) => metronome.setBpm(Number(e.target.value))}
                  aria-label="BPM slider"
                  className="w-full accent-accent"
                />
                <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
                  <span>40</span>
                  <span>240</span>
                </div>
              </div>

              {/* Time signature */}
              <div role="group" aria-label="Beats per measure" className="flex gap-2">
                {BEATS_OPTIONS.map((n) => (
                  <Button
                    key={n}
                    variant={metronome.beatsPerMeasure === n ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => metronome.setBeatsPerMeasure(n)}
                    aria-pressed={metronome.beatsPerMeasure === n}
                  >
                    {n}/4
                  </Button>
                ))}
              </div>

              {/* Controls */}
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  size="lg"
                  onClick={metronome.tapTempo}
                  className="w-28 rounded-full font-mono text-xs tracking-widest uppercase"
                  aria-label="Tap tempo"
                >
                  Tap
                </Button>
                <Button
                  onClick={metronome.isPlaying ? metronome.stop : metronome.start}
                  variant={metronome.isPlaying ? 'destructive' : 'default'}
                  size="lg"
                  className="w-28 rounded-full font-mono text-xs tracking-widest uppercase"
                  aria-label={metronome.isPlaying ? 'Stop metronome' : 'Start metronome'}
                >
                  {metronome.isPlaying ? 'Stop' : 'Start'}
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Duel */}
        <TabsContent value="duel" className="flex-1 mt-0">
          <div className="flex min-h-[calc(100vh-57px)] flex-col items-center justify-center px-6 py-8">
            <DuelPanel />
          </div>
        </TabsContent>
      </Tabs>
      {children}
      <footer className="border-t border-border px-6 py-6 text-center">
        <div className="flex items-center justify-center gap-4">
          <Link
            href="/guides"
            className="text-sm text-muted-foreground underline underline-offset-4"
          >
            Guides
          </Link>
          <Link
            href="/privacy"
            className="text-sm text-muted-foreground underline underline-offset-4"
          >
            Privacy Policy
          </Link>
        </div>
      </footer>
    </main>
  )
}
