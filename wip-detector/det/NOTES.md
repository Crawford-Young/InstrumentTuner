# Notes
- 00:47 Finding: ALL of live's wrong readings are too LOW (true/2, /3, /4), never too high. Harness: lib.mjs (generators), analyse.mjs (FFT copy of live, verified equal: check-fast.mjs),
  cache.mjs/cacheall.sh (frames -> c/*.v8), rules.mjs (table), err.mjs (error types), up.mjs (the rule).
- Rule "up": run live unchanged; if a dip at shown lag / k (k>=2) is as deep (within .003+depth, cap .015) and the dip at the shown lag is < .2, take the shorter lag.
  dev seeds 1-40, 44.1k: melody 14-17% -> ~1%, no group worse. "feed" (corrected value goes into live's history) a bit better than "shadow" (live's state untouched).
- 00:50 Better rule ("feed2" in up.mjs): the shorter lag T=L/k also counts if any dip at a multiple of T that is not a multiple of L is as deep as the shown dip (sampling makes single high-note dips shallow).
  dev: wrong mean 8.17% -> 4.94%, 0 runs worse of 1080. near=.2 slightly better. Plan: keep live's direct loop at forced 44.1 kHz (CPU same, tiny diff), device rate only as fallback when connecting throws;
  correct before the 7-median history (feed); clear prev on silence; look for shorter lags up to 2200 Hz (C7) in the correction only. TODO: real caches (c/real-*), 48k, held-out seeds 1001+.
- 01:00 Real caches: feed2 is worse than live in "violin over another" (+3 frames) -> use shadow2: live's state untouched, only the SHOWN value corrected. clean .1, base .003, rel 0, near .05: real 25.31->21.05, 5 runs worse, no group worse.
  scan.mjs = compact variant table; worse.mjs = runs that got worse; trace.mjs = one run. NEXT: dev44 rebuilt with group 'odd partials weak', held-out seeds 1001+, 48k, then implement in hook (after the median).
- 01:05 FROZEN: shadow2 clean .1 base .003 rel 0 near .05 clear 1, harmonic slack .03 and .02*sqrt(r), top 2200 Hz. Held-out: c/held44-*, c/held48-* (seeds 1001-1040)
- 01:03 IMPLEMENTED in /tmp/wt-det (pitch.ts readPitch/raiseOctave, hook, resume throttle 100 ms, tests; red.log/green.log/test.log). Left: held-out tables, final.mjs (real hook code on held-out), 48k decision, CPU, mutation check, microphone e2e, repo CLAUDE.md, RESULTS.md.
- 01:08 mut.sh written (run only when no gate is running), tab.mjs + RESULTS.md done for held-out 44.1k and real
- 01:16 mutation check: all constants killed except DIP_THRESHOLD, which was redundant and is removed. CPU: new ~15% under live (subarray in the difference loop). First full gate run 609 passed, e2e 3 passed; rerun after this edit -> test2.log, e2e2.log. Left: 48k table (c/held48), then the report.
- 01:16 48 kHz: new is worse than live at 44.1 in 2 groups (low to high 2 s 1.8->2.2, decaying 0.1->0.4), so the forced 44.1 kHz context STAYS. Running: test3.log (final gate), then 60 more sweep seeds c/sweep44-*, c/sweep48-* (c/sweep.done)
- 01:22 FAIL on 100 seeds: low to high 1.2 s 35.6 -> 36.0, 2 runs worse (seeds 1041-1100, now 'seen'). Any fix must be validated on fresh seeds 2001-2100.
- 01:28 Cause: clear-on-silence also fired on loud pitchless frames. Now clears only when dips is empty (real silence). Validating on FRESH seeds: c/f-* = 2001-2040 all groups, c/g-* = 2041-2100 low to high. 48 kHz stays rejected (live itself is worse there).
- 01:35 DONE. Final gates f-*.log all EXIT:0; RESULTS.md has the final tables. Uncommitted in /tmp/wt-det.
