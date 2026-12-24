export W=$1; shift; o=$1; shift
for p in "$@"; do set -- $p; echo "##### $p"; timeout 2400 node $1.mjs $2 $3 $4 2>/dev/null; done > fin-W$W-$o.txt
