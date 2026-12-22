'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useAudioAnalyzer } from '@/hooks/useAudioAnalyzer'
import { usePitchDetector } from '@/hooks/usePitchDetector'
import { useMetronome } from '@/hooks/useMetronome'
import { useDuelMatch } from '@/hooks/useDuelMatch'
import { TunerGauge } from '@/components/TunerGauge'
import { StringSelector } from '@/components/StringSelector'
import { MetronomeBeat } from '@/components/MetronomeBeat'
import { DuelPanel } from '@/components/duel/DuelPanel'
import { ThemeToggle } from '@/components/ThemeToggle'
import { MicErrorAlert } from '@/components/MicErrorAlert'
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
  TooltipProvider,
} from '@/lib/ui'

type Mode = 'tuner' | 'note-detector' | 'metronome' | 'duel'

const MAX_NEEDLE_CENTS = 50
const BEATS_OPTIONS = [2, 3, 4] as const

function getTuneStatus(cents: number | null): string | null {
  if (cents === null) return null
  if (Math.abs(cents) <= 5) return 'Tuned'
  return cents < 0 ? 'Tune up' : 'Tune down'
}

function formatCentsPill(cents: number | null): string | null {
  if (cents === null) return null
  const rounded = Math.round(cents) || 0
  if (rounded === 0) return '0¢ · Tuned'
  return rounded > 0 ? `+${rounded}¢` : `${rounded}¢`
}

function MicIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  )
}

interface TunerAppProps {
  // Server-rendered content shown below the tool (the homepage intro).
  readonly children?: React.ReactNode
}

export function TunerApp({ children }: TunerAppProps): React.ReactNode {
  const [mode, setMode] = useState<Mode>('tuner')
  const [selectedInstrument, setSelectedInstrument] = useState<Instrument>(INSTRUMENTS[0])
  const [lockedStringIndex, setLockedStringIndex] = useState<number | null>(null)

  const { timeDomainData, sampleRate, isRunning, error, start, stop } = useAudioAnalyzer()
  const { detectedFreq, closestNote, centsDeviation } = usePitchDetector(timeDomainData, sampleRate)
  const metronome = useMetronome()
  const duelMatch = useDuelMatch()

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
  const centsPill = formatCentsPill(rawCents)

  const handleInstrumentChange = (id: string) => {
    const instrument = INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0]
    setSelectedInstrument(instrument)
    setLockedStringIndex(null)
  }

  const triggerCls =
    'flex-1 min-h-11 rounded-md px-2 text-sm font-medium transition-all motion-reduce:transition-none sm:px-4'

  return (
    <TooltipProvider>
      <main className="relative flex min-h-screen flex-col bg-background">
        <div
          className="pointer-events-none fixed inset-0 -z-10"
          style={{
            background:
              'radial-gradient(ellipse 80% 40% at 50% 0%, rgb(var(--accent) / 0.06) 0%, transparent 60%)',
          }}
        />

        <Tabs
          value={mode}
          onValueChange={(v) => setMode(v as Mode)}
          className="flex flex-1 flex-col"
        >
          <header className="sticky top-0 z-10 border-b border-border/40 bg-background/80 backdrop-blur-sm">
            <nav
              aria-label="Primary"
              className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 sm:flex-nowrap"
            >
              <span className="shrink-0 font-mono text-xs font-semibold tracking-wider uppercase text-foreground">
                Cy&apos;s Music
              </span>

              <TabsList
                variant="pills"
                className="order-3 flex h-auto w-full max-w-lg [@media(pointer:coarse)]:h-auto sm:order-2 sm:flex-1"
              >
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

              <div className="order-2 flex items-center gap-1.5 sm:order-3">
                {isRunning && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={stop}
                    aria-label="Live microphone — stop"
                    className="min-h-11 gap-1.5 rounded-full border-accent/40 bg-accent-subtle px-3 font-mono text-xs text-accent-subtle-foreground hover:bg-accent-subtle/80 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <MicIcon />
                    <span>Live</span>
                  </Button>
                )}
                <Link
                  href="/guides"
                  className="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Guides
                </Link>
                <ThemeToggle />
              </div>
            </nav>
          </header>

          {/* Tuner */}
          <TabsContent value="tuner" className="mt-0 flex-1">
            <div className="flex min-h-[calc(100dvh-65px)] flex-col items-center justify-center px-6 py-8">
              <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-6 shadow-sm">
                <div className="flex flex-col items-center gap-1">
                  <h1 className="text-xl font-semibold tracking-tight text-foreground">
                    Instrument Tuner
                  </h1>
                  <p className="font-mono text-[10px] tracking-[0.25em] uppercase text-muted-foreground">
                    Chromatic · Real-time
                  </p>
                </div>

                <Select value={selectedInstrument.id} onValueChange={handleInstrumentChange}>
                  <SelectTrigger className="min-h-11 w-40" aria-label="Instrument">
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

                <div className="flex flex-col items-center gap-1.5">
                  <p
                    className={`font-mono text-xl font-semibold tracking-widest ${
                      tuneStatus === 'Tuned' ? ACCENT_TEXT : 'text-foreground/70'
                    }`}
                  >
                    {tuneStatus ?? '—'}
                  </p>
                  <span
                    className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-xs tabular-nums ${
                      tuneStatus === 'Tuned'
                        ? 'border-accent/40 bg-accent-subtle text-accent-subtle-foreground'
                        : 'border-border bg-surface-raised text-muted-foreground'
                    }`}
                  >
                    {centsPill ?? '—¢'}
                  </span>
                </div>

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

                {error && <MicErrorAlert error={error} onRetry={start} />}

                <Button
                  onClick={isRunning ? stop : start}
                  variant={isRunning ? 'destructive' : 'default'}
                  size="lg"
                  className="min-h-11 w-32 rounded-full font-mono text-xs tracking-widest uppercase"
                  aria-label={isRunning ? 'Stop microphone' : 'Start microphone'}
                >
                  {isRunning ? 'Stop' : 'Start'}
                </Button>
              </div>
            </div>
          </TabsContent>

          {/* Note Detector */}
          <TabsContent value="note-detector" className="mt-0 flex-1">
            <div className="flex min-h-[calc(100dvh-65px)] flex-col items-center justify-center px-6 py-8">
              <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-6 shadow-sm">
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
                    className={`text-[96px] font-bold leading-none tracking-tight tabular-nums transition-colors motion-reduce:transition-none ${
                      closestNote ? 'text-foreground' : 'font-mono text-muted-foreground'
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

                {error && <MicErrorAlert error={error} onRetry={start} />}

                <Button
                  onClick={isRunning ? stop : start}
                  variant={isRunning ? 'destructive' : 'default'}
                  size="lg"
                  className="min-h-11 w-32 rounded-full font-mono text-xs tracking-widest uppercase"
                  aria-label={isRunning ? 'Stop microphone' : 'Start microphone'}
                >
                  {isRunning ? 'Stop' : 'Start'}
                </Button>
              </div>
            </div>
          </TabsContent>

          {/* Metronome */}
          <TabsContent value="metronome" className="mt-0 flex-1">
            <div className="flex min-h-[calc(100dvh-65px)] flex-col items-center justify-center px-6 py-8">
              <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-2xl border border-border bg-surface p-6 shadow-sm">
                <div className="flex flex-col items-center gap-1">
                  <h1 className="text-xl font-semibold tracking-tight text-foreground">
                    Metronome
                  </h1>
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
                    className="min-h-11 w-full cursor-pointer accent-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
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
                      className="min-h-11 min-w-11"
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
                    className="min-h-11 w-28 rounded-full font-mono text-xs tracking-widest uppercase"
                    aria-label="Tap tempo"
                  >
                    Tap
                  </Button>
                  <Button
                    onClick={metronome.isPlaying ? metronome.stop : metronome.start}
                    variant={metronome.isPlaying ? 'destructive' : 'default'}
                    size="lg"
                    className="min-h-11 w-28 rounded-full font-mono text-xs tracking-widest uppercase"
                    aria-label={metronome.isPlaying ? 'Stop metronome' : 'Start metronome'}
                  >
                    {metronome.isPlaying ? 'Stop' : 'Start'}
                  </Button>
                </div>
              </div>
            </div>
          </TabsContent>

          {/* Duel */}
          <TabsContent value="duel" className="mt-0 flex-1">
            <div className="flex min-h-[calc(100dvh-65px)] flex-col items-center justify-center px-6 py-8">
              <DuelPanel match={duelMatch} />
            </div>
          </TabsContent>
        </Tabs>
        {children}
        <footer className="border-t border-border px-6 py-6 text-center">
          <div className="flex items-center justify-center gap-4">
            <Link
              href="/guides"
              className="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Guides
            </Link>
            <Link
              href="/privacy"
              className="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Privacy Policy
            </Link>
          </div>
        </footer>
      </main>
    </TooltipProvider>
  )
}
