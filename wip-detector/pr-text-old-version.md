## What

The tuner sometimes shows a note an octave or more too low (E2 for a played E3, for instance), mostly while a string rings or when notes follow each other. This fixes part of that.

A sound that repeats every 5 ms also repeats every 10, 15 and 20 ms, and the detector sometimes picks one of those longer periods. Now, when a shorter period repeats just as well, the shown note moves up to it. The detector's own reading and its history are unchanged.

Two cases look the same but are not, so the note isn't raised there:

- **The first 200 ms of a note.** A reed's or an organ's first partial comes in last, so its attack looks like a note an octave higher. A note that is misread from its start is therefore corrected 200 ms late.
- **A note whose shorter period has been coming closer for a while.** That is a low note whose odd partials fade.

A suspended audio context is also asked to resume at most every 100 ms instead of on every frame.

## Compared with the live detector

Share of the time a wrong note is shown, at 60 frames a second:

| Case | Live | New |
|---|---|---|
| Real: same string plucked again | 11.7% | 2.4% |
| Real: notes in turn | 19.3% | 8.3% |
| Real: one note alone | 7.2% | 4.5% |
| Real: open strings, low to high | 14.5% | 10.8% |
| Real: neighbouring string, going up | 14.3% | 10.4% |
| Real: second string higher, first still ringing | 58.3% | 56.6% |
| Real: second string lower, first still ringing | 8.8% | 7.0% |
| Real: back to the first string | 31.1% | 30.4% |
| Real: violin / trumpet over another note | 34.6% / 53.2% | same |
| Generated melody: guitar | 13.1% | 2.3% |
| Generated melody: brass / violin / flute | 19.5% / 14.0% / 19.6% | 0.4% / 0.2% / 0.1% |

After the limits were fixed, a set of 2,460 runs not used before (the same recordings with other gaps and filters, and new generated tones):

| Case | Live | New |
|---|---|---|
| Full-length notes | 8.3% | 5.7% |
| Same note after silence | 9.6% | 6.7% |
| Other note after silence | 14.4% | 6.2% |
| Through a thin microphone | 10.7% | 7.9% |
| Weak first partial | 15.9% | 14.7% |
| Odd partials fading / steady tone in loud noise | 0% | 0% |

No run in any set shows a wrong note for more frames than live, at 60 or 30 frames a second. A further 440 runs through the app's own detector code, with new seeds, gave the same result: none worse.

## Limits

- The limits were tuned on the sets in the table, so those figures are not an independent test. The second table is, except that its recordings are the same ones.
- In some runs (41 of 3,511 real ones) the shown note changes octave at least twice more often than live, because it is right for part of the time instead of wrong throughout.
- Two strings ringing together is still often wrong, as the table shows. So is a sound whose odd harmonics are nearly missing (92%, the same as live).
- Not tried on a real phone or with a real microphone.
- The recordings aren't in the repo.

## Checks

tsc, lint, prettier; 680 unit tests at 100% on all four metrics; the microphone e2e tests in Chromium.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_018yskHZobVPYJwQGTpNMVoT
