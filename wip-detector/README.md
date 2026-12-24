# Octave rule: comparison scripts (not for merging)

Resume state for `claude/better-detector`; its commit message says what is checked and what isn't.
The recordings aren't here (their licences are unchecked), so a rerun has to fetch them again.
Paths in the scripts point at the container they were written in.

- `det/portv.mjs` compares a rule with the live detector on cached sets (`W` = PROOF_MS, `Z` = SETTLED_MS).
- `det/direct3.mjs` runs the app's own `readPitch` end to end. `det/octave-new.ts` is an older rule: copy the current one first.
- `probes/` are the reviewer's cases: p4 made-up tones, p7 filters and frame rates, p2 two notes in turn, p8 more instruments, p9 restruck notes, p10 fast fades.
- `pr-text-old-version.md` describes the version that failed review; its numbers must be redone.
- `probes/late.mjs`: a low note whose start was never heard; the case that parked this. `tap.mjs`: knocks; `bend.mjs`, `slide.mjs`, `gaps.mjs`: the second review.
