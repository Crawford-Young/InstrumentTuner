cd /tmp/claude-0/s/914225448214/scratchpad/det
for w in 200 300 400; do for set in real hard third n g; do echo "== W$w $set"; W=$w EARLY=.25 node --max-old-space-size=5000 portv.mjs c/$set-*.v8 2>/dev/null; done; done > c/portv-W.txt
