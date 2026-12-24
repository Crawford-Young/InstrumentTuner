# cacheall.sh <name> <sr> <from> <to>
for s in 0 1 2; do node --max-old-space-size=3500 cache.mjs c/$1-$s.v8 $2 $3 $4 $s/3 & done; wait
