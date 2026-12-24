export W=$1
for p in "p8 0 1" "p4 0 250" "p7 0 1" "p2 0 1 60" "p3 0 1" "p1 0 1 60"; do set -- $p; echo "##### $p"; timeout 1500 node $1.mjs $2 $3 $4 2>/dev/null; done > all-W$W.txt
