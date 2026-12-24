import Link from 'next/link'

import { GUIDES, guidePath } from '@/lib/guides'

// The three guides a new visitor most likely wants next, in reading order.
export const INTRO_GUIDE_SLUGS: readonly string[] = [
  'how-to-tune-a-guitar-by-ear',
  'reading-a-chromatic-tuner',
  'standard-tuning-reference',
]

// Publisher prose under the tool, so a visitor (or a reviewer) landing on the
// homepage sees what the site is. Every claim is checked against the app source:
// instruments and tunings (src/lib/instruments.ts), the ±5-cent band (TunerGauge), nearest-
// note detection (src/lib/pitch.ts, 65–2000 Hz), the BPM range (useMetronome)
// and time signatures (src/app/_components/TunerApp.tsx), the Duel modes
// (DuelSetup, one device), the microphone handling (/privacy, useAudioAnalyzer),
// working offline (public/sw.js).
// The homepage never carries ads, whatever this intro's length.
export function HomeIntro(): React.ReactNode {
  const guides = INTRO_GUIDE_SLUGS.flatMap((slug) => GUIDES.filter((guide) => guide.slug === slug))

  return (
    <section
      aria-labelledby="home-intro-heading"
      className="mx-auto w-full max-w-2xl px-6 py-10 text-muted-foreground"
    >
      <h2 id="home-intro-heading" className="text-lg font-semibold tracking-tight text-foreground">
        A free tuner, metronome and tempo game in your browser
      </h2>
      <p className="mt-3 leading-relaxed">
        Instrument Tuner listens through your microphone and shows how far each note sits from its
        target, measured in cents. Pick guitar, ukulele or Bb trumpet, play a note, and bring the
        needle into the green ±5-cent band. Guitar also comes in Drop D, DADGAD, Open G, Open D and
        a half step down, ukulele in low G, and Chromatic follows the nearest note. The Note
        Detector tab (Notes on phones) names the nearest note and shows the frequency it hears in
        hertz. The Metronome runs from 40 to 240 BPM in 2/4, 3/4 or 4/4, with tap tempo for matching
        a song. Duel is a two-player tempo game on one device: tap a BPM you are shown, or guess one
        you hear.
      </p>
      <p className="mt-3 leading-relaxed">
        The audio is analysed entirely in your browser. It is never recorded or sent to a server,
        and the microphone is only requested after you press Start. After your first visit, all four
        tools also open without a connection.
      </p>
      <h3 className="mt-6 text-sm font-semibold text-foreground">Start with a guide</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {guides.map((guide) => (
          <li key={guide.slug}>
            <Link href={guidePath(guide.slug)} className="underline underline-offset-4">
              {guide.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
