'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useAudioAnalyzer } from '@/hooks/useAudioAnalyzer'
import { usePitchDetector } from '@/hooks/usePitchDetector'
import { useMetronome } from '@/hooks/useMetronome'
import { useDuelMatch } from '@/hooks/useDuelMatch'
import { TunerGauge, roundCents } from '@/components/TunerGauge'
import { StringSelector } from '@/components/StringSelector'
import { MetronomeBeat } from '@/components/MetronomeBeat'
import { DuelPanel } from '@/components/duel/DuelPanel'
import { ThemeToggle } from '@/components/ThemeToggle'
import { MicErrorAlert } from '@/components/MicErrorAlert'
import {
  INSTRUMENTS,
  INSTRUMENT_GROUPS,
  detectClosestString,
  type Instrument,
  type StringTuning,
} from '@/lib/instruments'
import { ACCENT_TEXT } from '@/lib/accent-text'
import { focusInView } from '@/lib/focus-in-view'
import {
  Button,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/lib/ui'

type Mode = 'tuner' | 'note-detector' | 'metronome' | 'duel'

const MAX_NEEDLE_CENTS = 50
const TUNED_CENTS = 5
// Speech holds on to "Tuned" until the string drifts this far, so a pitch hovering on the
// 5 cent edge still settles on one result.
const TUNED_RELEASE_CENTS = 8
// How long that hold lasts past the last in-tune reading. Before "Tuned" is spoken it is short:
// a string that passes through and rests just outside is not in tune. After, it is long enough
// for a pitch on the edge to come back in; one that stays out rests there, and with SETTLE_MS
// on top, speech agrees with the screen again 1.8 seconds after the string left.
const UNSPOKEN_HOLD_MS = 300
const SPOKEN_HOLD_MS = 1000
const BEATS_OPTIONS = [2, 3, 4] as const
// How long a result must hold before it is spoken: past a plucked string's sharp attack.
const SETTLE_MS = 800

// The tuner's phone layout covers narrow screens and short ones (a phone on its side).
// There Start sits beside the instrument picker, above the fold; elsewhere it closes the
// card. Each place has its own button, so tab order always matches what is on screen.
const PHONE_ONLY = 'hidden [@media(max-width:639px),(max-height:479px)]:inline-flex'
const NOT_PHONE = '[@media(max-width:639px),(max-height:479px)]:hidden'

// A large text size wraps the header over much of a phone, so there it scrolls away with the
// page. em in a media query is the browser's text size. 17em takes in a 390px phone at 150%
// (16.25em), and 16em of height a phone on its side. At normal text they are 272px and 256px,
// smaller than the phones this layout is for, so there the header stays put.
const SCROLLS_WITH_PAGE = '[@media(max-width:17em),(max-height:16em)]:static'

// focus() scrolls just far enough to bring an element on screen, which would leave it behind the
// header, so everything outside the header asks for more room than the header takes. That is at
// most 9.3rem on a phone (both stop buttons on a row of their own) and 4.6rem from sm up. The
// header's own controls are left out: focusing one must not scroll the page.
const CLEAR_OF_HEADER =
  '[&_:not(header_*)]:scroll-mt-40 sm:[&_:not(header_*)]:scroll-mt-20 [@media(max-width:17em),(max-height:16em)]:[&_:not(header_*)]:scroll-mt-0!'

// Both take whole cents, so the word and the number always agree.
function getTuneStatus(cents: number | null): string | null {
  if (cents === null) return null
  if (Math.abs(cents) <= TUNED_CENTS) return 'Tuned'
  return cents < 0 ? 'Tune up' : 'Tune down'
}

function formatCentsPill(cents: number | null): string | null {
  if (cents === null) return null
  if (cents === 0) return '0¢ · Tuned'
  return cents > 0 ? `+${cents}¢` : `${cents}¢`
}

// Screen readers say "number" for "#".
function spokenNote(note: string): string {
  return note.replace('#', ' sharp ')
}

const HEADER_STOP =
  'min-h-11 min-w-11 gap-1.5 rounded-full border-accent/40 bg-accent-subtle px-3 font-mono text-xs text-accent-subtle-foreground hover:bg-accent-subtle/80 focus-visible:ring-2 focus-visible:ring-ring'

function MetronomeIcon() {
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
      <path d="M9 3h6l4 18H5L9 3Z" />
      <path d="M6 16h12" />
      <path d="m12 16 7-10" />
    </svg>
  )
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
  const { detectedFreq, closestNote, closestPitch, centsDeviation } = usePitchDetector(
    timeDomainData,
    sampleRate,
  )
  const metronome = useMetronome()
  const duelMatch = useDuelMatch()
  const mainRef = useRef<HTMLElement>(null)
  const [heldNote, setHeldNote] = useState<string | null>(null)
  const [spokenResult, setSpokenResult] = useState('')

  const isChromatic = selectedInstrument.strings.length === 0
  const autoDetectedString =
    detectedFreq !== null && !isChromatic
      ? detectClosestString(detectedFreq, selectedInstrument)
      : null
  const autoDetectedIndex =
    autoDetectedString !== null ? selectedInstrument.strings.indexOf(autoDetectedString) : null
  const nearestNote: StringTuning | null =
    closestNote !== null && closestPitch !== null
      ? { name: closestNote, frequency: closestPitch }
      : null

  const lockedString =
    lockedStringIndex !== null ? selectedInstrument.strings[lockedStringIndex] : null
  const activeString = isChromatic ? nearestNote : (lockedString ?? autoDetectedString)

  const rawCents = activeString !== null ? centsDeviation(activeString.frequency) : null
  const clampedCents =
    rawCents !== null ? Math.max(-MAX_NEEDLE_CENTS, Math.min(MAX_NEEDLE_CENTS, rawCents)) : null

  const wholeCents = roundCents(rawCents)
  const tuneStatus = getTuneStatus(wholeCents)
  const centsPill = formatCentsPill(wholeCents)

  const handleInstrumentChange = (id: string) => {
    const instrument = INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0]
    setSelectedInstrument(instrument)
    setLockedStringIndex(null)
  }

  // Only the spoken result holds on to "Tuned"; the screen follows every reading.
  const activeNote = activeString?.name ?? null
  const isInTune = tuneStatus === 'Tuned'
  const isNear = wholeCents !== null && Math.abs(wholeCents) <= TUNED_RELEASE_CENTS
  const isHeld = isInTune || (isNear && activeNote === heldNote)
  const nextHeldNote = isHeld ? activeNote : null
  if (nextHeldNote !== heldNote) setHeldNote(nextHeldNote)

  const tuningResult =
    activeNote !== null && tuneStatus !== null
      ? `${spokenNote(activeNote)}: ${isHeld ? 'Tuned' : tuneStatus}`
      : ''
  const isHeldOutside = isHeld && !isInTune
  const holdMs = spokenResult === tuningResult ? SPOKEN_HOLD_MS : UNSPOKEN_HOLD_MS
  useEffect(() => {
    if (!isHeldOutside) return
    const timer = setTimeout(() => setHeldNote(null), holdMs)
    return () => clearTimeout(timer)
  }, [isHeldOutside, holdMs])

  const spokenResults: Partial<Record<Mode, string>> = {
    tuner: tuningResult,
    'note-detector': spokenNote(closestNote ?? ''),
  }

  // Speaks a result once it has held steady. Readings arrive about 30 times a second, so the
  // text only changes when the message does. Silence settles too: it empties the region, so a
  // replayed string is spoken again.
  const message = spokenResults[mode] ?? ''
  useEffect(() => {
    const timer = setTimeout(() => setSpokenResult(message), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [message])

  // Two header stop buttons fit a phone only as bare icons, packed closer at 320px.
  const bothRunning = isRunning && metronome.isPlaying

  // For buttons that disappear when pressed, which would drop focus to the body. A hidden
  // element ignores focus(), so of the two microphone buttons the one on screen takes it.
  const moveFocus = (selector: string, focus = focusInView) => {
    mainRef.current?.querySelectorAll<HTMLElement>(selector).forEach((el) => focus(el))
  }

  // The two layouts have a Start button each. When the window changes from one to the other,
  // focus moves to the button that is now on screen, and the page stays where it was scrolled.
  // The browser may have dropped focus from the hidden one before the resize event, so the
  // last focused element is remembered.
  useEffect(() => {
    let lastFocused: Element | null = null
    const isHidden = (element: Element) => element.getClientRects().length === 0
    const onFocusIn = (event: FocusEvent) => {
      lastFocused = event.target as Element
    }
    const onFocusOut = (event: FocusEvent) => {
      if (!isHidden(event.target as Element)) lastFocused = null
    }
    const onResize = () => {
      if (!lastFocused?.isConnected || !isHidden(lastFocused)) return
      moveFocus(`[aria-label="${lastFocused.getAttribute('aria-label')}"]`, (el) =>
        el.focus({ preventScroll: true }),
      )
    }
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // Tab moves focus right after the key goes down. Firefox then leaves a control that is partly
  // behind the header where it is, so once focus has moved, scroll the rest of it into view.
  // Listens on the document because Tab may be pressed while nothing has focus.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const before = document.activeElement
      requestAnimationFrame(() => {
        const focused = document.activeElement
        if (focused === before || !mainRef.current?.contains(focused)) return
        focused?.scrollIntoView({ block: 'nearest' })
      })
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const stopFromHeader = (stopSound: () => void) => {
    stopSound()
    moveFocus('[role="tab"][aria-selected="true"]')
  }

  const retryMic = () => {
    moveFocus('[aria-label="Start microphone"]')
    void start()
  }

  const renderMicButton = (className: string) => (
    <Button
      onClick={isRunning ? stop : start}
      variant={isRunning ? 'destructive' : 'default'}
      size="lg"
      className={`min-h-11 rounded-full font-mono text-xs tracking-widest uppercase ${className}`}
      aria-label={isRunning ? 'Stop microphone' : 'Start microphone'}
    >
      {isRunning ? 'Stop' : 'Start'}
    </Button>
  )

  const renderMetronomeButton = (className: string) => (
    <Button
      onClick={metronome.isPlaying ? metronome.stop : metronome.start}
      variant={metronome.isPlaying ? 'destructive' : 'default'}
      size="lg"
      className={`min-h-11 rounded-full font-mono text-xs tracking-widest uppercase ${className}`}
      aria-label={metronome.isPlaying ? 'Stop metronome' : 'Start metronome'}
    >
      {metronome.isPlaying ? 'Stop' : 'Start'}
    </Button>
  )

  const triggerCls =
    'flex-1 min-h-11 rounded-md px-1 text-sm font-medium transition-all motion-reduce:transition-none lg:px-4'

  return (
    <main
      ref={mainRef}
      className={`relative flex min-h-screen flex-col bg-background ${CLEAR_OF_HEADER}`}
    >
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'radial-gradient(ellipse 80% 40% at 50% 0%, rgb(var(--accent) / 0.06) 0%, transparent 60%)',
        }}
      />

      <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)} className="flex flex-1 flex-col">
        <header
          className={`sticky top-0 z-10 border-b border-border/40 bg-background/80 backdrop-blur-sm ${SCROLLS_WITH_PAGE}`}
        >
          <nav
            aria-label="Primary"
            className={`mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-[min(1rem,5vw)] py-2.5 sm:flex-nowrap ${
              bothRunning ? 'max-[359px]:gap-x-2' : ''
            }`}
          >
            <span className="shrink-0 font-mono text-xs font-semibold tracking-wider uppercase text-foreground">
              Cy&apos;s Music
            </span>

            <TabsList
              variant="pills"
              className="order-3 flex h-auto w-full max-w-lg max-sm:flex-wrap [@media(pointer:coarse)]:h-auto sm:order-2 sm:flex-1"
            >
              <TabsTrigger value="tuner" variant="pills" className={triggerCls}>
                Tuner
              </TabsTrigger>
              <TabsTrigger value="note-detector" variant="pills" className={triggerCls}>
                <span className="md:hidden">Notes</span>
                <span className="hidden md:inline">Note Detector</span>
              </TabsTrigger>
              <TabsTrigger value="metronome" variant="pills" className={triggerCls}>
                Metronome
              </TabsTrigger>
              <TabsTrigger value="duel" variant="pills" className={triggerCls}>
                Duel
              </TabsTrigger>
            </TabsList>

            <div
              className={`order-2 flex items-center justify-end gap-1.5 sm:order-3 [@media(max-width:17em)]:flex-wrap ${
                bothRunning ? 'max-[359px]:gap-0.5' : ''
              }`}
            >
              {isRunning && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => stopFromHeader(stop)}
                  aria-label="Live microphone — stop"
                  className={HEADER_STOP}
                >
                  <MicIcon />
                  <span
                    className={
                      bothRunning
                        ? 'max-[389px]:hidden sm:max-md:hidden [@media(max-width:17em)]:hidden'
                        : ''
                    }
                  >
                    Live
                  </span>
                </Button>
              )}
              {metronome.isPlaying && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => stopFromHeader(metronome.stop)}
                  aria-label={`Metronome at ${metronome.bpm} BPM — stop`}
                  className={HEADER_STOP}
                >
                  <MetronomeIcon />
                  <span className={bothRunning ? 'max-lg:hidden' : ''}>{metronome.bpm}</span>
                </Button>
              )}
              <Link
                href="/guides"
                className={`inline-flex min-h-11 items-center rounded-md px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  bothRunning ? 'max-[359px]:px-1' : ''
                }`}
              >
                Guides
              </Link>
              <ThemeToggle />
            </div>
          </nav>
        </header>

        {/* Tuner */}
        <TabsContent value="tuner" className="mt-0 flex-1">
          <div className="flex min-h-[calc(100dvh-65px)] flex-col items-center justify-center px-6 py-8 max-sm:min-h-[calc(100dvh-125px)] [@media(max-width:639px),(max-height:479px)]:px-[min(1rem,5vw)] [@media(max-width:639px),(max-height:479px)]:py-3">
            <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-6 shadow-sm [@media(max-width:639px),(max-height:479px)]:gap-3 [@media(max-width:639px),(max-height:479px)]:p-4 [@media(max-width:639px),(max-height:479px)]:px-[min(1rem,5vw)]">
              <div className="flex flex-col items-center gap-1">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">
                  Instrument Tuner
                </h1>
                <p className="font-mono text-[10px] tracking-[0.25em] uppercase text-muted-foreground">
                  Real-time
                </p>
              </div>

              <div className="flex w-full flex-wrap items-center justify-center gap-2">
                <Select value={selectedInstrument.id} onValueChange={handleInstrumentChange}>
                  <SelectTrigger
                    className="min-h-11 w-37.5 max-w-full px-2.5"
                    aria-label="Instrument"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  {/* Longer than a short screen: it scrolls inside the space there is. */}
                  <SelectContent className="max-h-(--radix-select-content-available-height)">
                    {INSTRUMENT_GROUPS.map((group, i) => (
                      <Fragment key={group.name}>
                        {i > 0 && <SelectSeparator />}
                        <SelectGroup aria-labelledby={undefined} aria-label={group.name}>
                          {group.instruments.map((instrument) => (
                            <SelectItem key={instrument.id} value={instrument.id}>
                              {instrument.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </Fragment>
                    ))}
                  </SelectContent>
                </Select>
                {renderMicButton(`w-24 shrink-0 px-4 ${PHONE_ONLY}`)}
              </div>

              {/* A microphone error takes the idle readout's place, so nothing moves. */}
              <div className="grid w-full grid-cols-1 items-center">
                <div
                  className={`col-start-1 row-start-1 flex flex-col items-center gap-4 [@media(max-width:639px),(max-height:479px)]:gap-2 [@media(min-width:480px)_and_(max-height:479px)]:flex-row [@media(min-width:480px)_and_(max-height:479px)]:justify-center ${
                    error ? 'invisible' : ''
                  }`}
                >
                  <TunerGauge cents={clampedCents} />

                  <div className="flex w-36 max-w-full flex-col items-center gap-1.5">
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
                </div>
                {error && (
                  <div className="col-start-1 row-start-1">
                    <MicErrorAlert error={error} onRetry={retryMic} />
                  </div>
                )}
              </div>

              {isChromatic ? (
                <p
                  className={`flex h-11 items-center text-5xl font-bold leading-none tracking-tight ${
                    nearestNote ? 'text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {nearestNote?.name ?? '—'}
                </p>
              ) : (
                <StringSelector
                  strings={selectedInstrument.strings}
                  autoDetectedIndex={autoDetectedIndex}
                  lockedIndex={lockedStringIndex}
                  onSelect={setLockedStringIndex}
                />
              )}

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

              {renderMicButton(`w-32 ${NOT_PHONE}`)}
            </div>
          </div>
        </TabsContent>

        {/* Note Detector */}
        <TabsContent value="note-detector" className="mt-0 flex-1">
          <div className="flex min-h-[calc(100dvh-65px)] flex-col items-center justify-center px-6 py-8 max-sm:min-h-[calc(100dvh-125px)] [@media(max-width:639px),(max-height:479px)]:px-[min(1rem,5vw)] [@media(max-width:639px),(max-height:479px)]:py-3">
            <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-6 shadow-sm [@media(max-width:639px),(max-height:479px)]:gap-3 [@media(max-width:639px),(max-height:479px)]:p-4 [@media(max-width:639px),(max-height:479px)]:px-[min(1rem,5vw)]">
              <div className="flex flex-col items-center gap-1">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">
                  Note Detector
                </h1>
                <p className="font-mono text-[10px] tracking-[0.25em] uppercase text-muted-foreground">
                  Chromatic · Real-time
                </p>
              </div>

              <div className="grid w-full grid-cols-1 items-center">
                <div
                  className={`col-start-1 row-start-1 flex flex-col items-center gap-2 [@media(min-width:480px)_and_(max-height:479px)]:flex-row ${error ? 'invisible' : ''}`}
                >
                  <p
                    className={`text-center text-[96px] font-bold leading-none [@media(min-width:480px)_and_(max-height:479px)]:w-1/2 tracking-tight tabular-nums transition-colors motion-reduce:transition-none ${
                      closestNote ? 'text-foreground' : 'font-mono text-muted-foreground'
                    }`}
                  >
                    {closestNote ?? '—'}
                  </p>
                  <div className="flex flex-col items-center gap-2 [@media(min-width:480px)_and_(max-height:479px)]:w-1/2">
                    <p className="font-mono text-2xl tabular-nums text-muted-foreground">
                      {detectedFreq !== null ? `${detectedFreq.toFixed(1)} Hz` : '— Hz'}
                    </p>
                    {/* Keeps its space when hidden, so the card doesn't jump as notes come and go. */}
                    <p
                      className={`font-mono text-xs tracking-widest uppercase text-muted-foreground ${closestNote ? 'invisible' : ''}`}
                    >
                      Awaiting signal
                    </p>
                  </div>
                </div>
                {error && (
                  <div className="col-start-1 row-start-1">
                    <MicErrorAlert error={error} onRetry={retryMic} />
                  </div>
                )}
              </div>

              {renderMicButton('w-32')}
            </div>
          </div>
        </TabsContent>

        {/* Metronome */}
        <TabsContent value="metronome" className="mt-0 flex-1">
          <div className="flex min-h-[calc(100dvh-65px)] flex-col items-center justify-center px-6 py-8 max-sm:min-h-[calc(100dvh-125px)] [@media(max-width:639px),(max-height:479px)]:px-[min(1rem,5vw)] [@media(max-width:639px),(max-height:479px)]:py-3">
            <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-2xl border border-border bg-surface p-6 shadow-sm [@media(max-width:639px),(max-height:479px)]:gap-3 [@media(max-width:639px),(max-height:479px)]:p-4 [@media(max-width:639px),(max-height:479px)]:px-[min(1rem,5vw)]">
              <div className="flex flex-col items-center gap-1">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Metronome</h1>
                <p className="font-mono text-[10px] tracking-[0.25em] uppercase text-muted-foreground">
                  Precision · Real-time
                </p>
              </div>

              {/* BPM display */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <div className="flex w-36 max-w-full flex-col items-center gap-6 [@media(max-width:639px),(max-height:479px)]:gap-1">
                  <p className="font-mono text-[min(4.5rem,30vw)] leading-none font-bold tabular-nums tracking-tight text-foreground">
                    {metronome.bpm}
                  </p>
                  <p className="font-mono text-xs tracking-widest uppercase text-muted-foreground">
                    BPM
                  </p>
                </div>
                {renderMetronomeButton(`w-24 shrink-0 px-4 ${PHONE_ONLY}`)}
              </div>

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
              <div
                role="group"
                aria-label="Beats per measure"
                className="flex flex-wrap justify-center gap-2"
              >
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
                {renderMetronomeButton(`w-28 ${NOT_PHONE}`)}
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Duel */}
        <TabsContent value="duel" className="mt-0 flex-1">
          <div className="flex min-h-[calc(100dvh-65px)] flex-col items-center justify-center px-6 py-8 max-sm:min-h-[calc(100dvh-125px)] [@media(max-width:639px),(max-height:479px)]:px-[min(1rem,5vw)] [@media(max-width:639px),(max-height:479px)]:py-3">
            <DuelPanel match={duelMatch} onListen={metronome.stop} />
          </div>
        </TabsContent>
      </Tabs>
      <p role="status" className="sr-only">
        {spokenResult}
      </p>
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
  )
}
