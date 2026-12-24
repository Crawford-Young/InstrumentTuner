cd /tmp/wt-det
m(){ cp $1 /tmp/claude-0/s/914225448214/scratchpad/mut.bak; python3 - "$1" "$2" "$3" <<'P'
import sys
p,a,b=sys.argv[1:];s=open(p).read();assert s.count(a)==1,a;open(p,'w').write(s.replace(a,b))
P
pnpm exec vitest run octave usePitch detector-sc useAudioAn --coverage.enabled=false >/tmp/claude-0/s/914225448214/scratchpad/mut.log 2>&1 && echo "SURVIVED: $4" || echo "caught: $4"; cp /tmp/claude-0/s/914225448214/scratchpad/mut.bak $1; }
O=src/lib/octave.ts; H=src/hooks/usePitchDetector.ts
m $H "octaveRef.current = restartNote(octaveRef.current, sampledAt)" "" "no restart on silence"
git diff --stat | cat
