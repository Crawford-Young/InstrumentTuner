#!/bin/bash
# each constant moved far: a test must fail. Restores the files.
cd /tmp/wt-det; m(){ cp $1 /tmp/claude-0/s/914225448214/scratchpad/det/orig.bak; sed -i "s/^const $2 = [-0-9.]*/const $2 = $3/" $1; cmp -s $1 /tmp/claude-0/s/914225448214/scratchpad/det/orig.bak && echo "NOCHANGE $2"; timeout 100 pnpm exec vitest run $4 >/dev/null 2>&1 && echo "SURVIVED $2=$3" || echo "killed $2=$3"; cp /tmp/claude-0/s/914225448214/scratchpad/det/orig.bak $1; }
P=src/lib/pitch.ts;T=src/__tests__/pitch.test.ts
for x in "MAX_RAISED_HZ 2000" "MAX_RAISED_HZ 2600" "DIP_THRESHOLD 0.05" "DIP_THRESHOLD 1.5" "CLEAN_DEPTH 0.05" "CLEAN_DEPTH 0.2" "SAME_DEPTH 0.001" "SAME_DEPTH 0.01" "NEAR_DEPTH 0.02" "NEAR_DEPTH 0.1" "HARMONIC_TOLERANCE 0.01" "HARMONIC_TOLERANCE 0.06" "MULTIPLE_TOLERANCE 0.007" "MULTIPLE_TOLERANCE 0.06"; do m $P $x $T; done
m src/hooks/useAudioAnalyzer.ts RESUME_INTERVAL_MS 0 src/__tests__/useAudioAnalyzer.test.ts; m src/hooks/useAudioAnalyzer.ts RESUME_INTERVAL_MS 300 src/__tests__/useAudioAnalyzer.test.ts
