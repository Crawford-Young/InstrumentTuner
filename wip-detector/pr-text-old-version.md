## What

The tuner sometimes shows a note an octave or more too low (E2 for a played E3, for instance). This corrects a part of those, and never shows a wrong note for longer than the live site does in any case measured.

A sound that repeats every 5 ms also repeats every 10, 15 and 20 ms, and the detector sometimes picks one of those longer periods. Now, once a shorter period has repeated just as well for 600 ms, the shown note moves up to it. The detector's own reading and its history are unchanged.

Two cases look the same but are not, so they set the limits:

- **The start of a note.** The first partial of a reed or an organ comes in last, so its attack looks like a note an octave higher. That is why it waits 600 ms.
- **A low note whose odd partials fade.** It was read right for a while first. A pitch that was read right for 90 ms is therefore never raised, whatever comes in between, until the microphone stops.

A suspended audio context is also asked to resume at most every 100 ms instead of on every frame.

## Compared with the live detector

Share of the time a wrong note is shown, at 60 frames a second:

| Case | Live | New |
|---|---|---|
| Real: notes in turn | 19.3% | 16.0% |
| Real: one note alone | 7.2% | 6.1% |
| Real: second string lower, first still ringing | 8.8% | 7.9% |
| Real: same string plucked again | 11.7% | 11.0% |
| Real: open strings, low to high | 14.5% | 13.8% |
| Real: second string higher, first still ringing | 58.3% | 58.0% |
| Real: back to the first string, neighbouring string twice, violin or trumpet over another note | 31.1%, 14.3%, 34.6%, 53.2% | same |
| Other gaps and filters: full-length notes | 8.3% | 7.2% |
| Other gaps and filters: other note after a silence | 14.4% | 11.1% |
| Other gaps and filters: through a thin microphone | 10.7% | 8.9% |
| Generated melody: violin | 26.7% | 18.1% |
| Generated melody: guitar / flute / brass | 16.1% / 19.6% / 16.3% | 15.4% / 18.7% / 16.3% |

No run shows a wrong note for more frames than live. That covers the recordings at 60 and 30 frames a second, 3,000 fading notes with a knock, made-up tones at 10 to 120 frames a second, and 440 runs through both detectors from start to end.

## Limits

- The gain is modest. Waiting a shorter time corrects far more, but then some organ-like tones and notes disturbed by a knock flash an octave too high, which the live site doesn't do.
- An octave leap up from a note that was already read right can still be shown an octave low, as it is now.
- When a note was read too low and the next one is an octave down, the second can appear up to 8 frames (0.13 s) later than now. The first gains more than that.
- In a few runs (5 of the real ones) the shown note changes octave at least twice more often than live, because it is right for part of the time instead of wrong throughout.
- The limits were tuned on these sets, so the figures are not an independent test.
- Not tried on a real phone or with a real microphone. The recordings aren't in the repo.

## Checks

tsc, lint, prettier and build; 697 unit tests at 100% on all four metrics; the microphone e2e tests in Chromium.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_018yskHZobVPYJwQGTpNMVoT
