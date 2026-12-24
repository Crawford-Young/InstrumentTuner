// mic stop/start and interruptions while a note fades; steady notes with weak odd partials; noisy octave drops
import * as S from '../rev-w/sim.mjs'
import { run } from '../rev-w/multi.mjs'
const TAU = 6.283185307, SR = S.SR, pre = S.N / SR
const mk = (dur, f, amp, noise = 3e-5) => { const x = new Float32Array(S.N + dur * SR); for (let i = S.N; i < x.length; i++) { const t = (i - S.N) / SR; for (let k = 1; k <= 12; k++) x[i] += (0.05 / k) * Math.min(1, t / 0.005) * amp(k, t) * Math.sin(TAU * k * f * t + k * k) } return S.noise(x, noise) }
const dB = (d) => 10 ** (d / 20)
const show = (n, o) => { if (o.W > o.B || process.env.ALL) console.log(n, 'liveWrong', o.liveBad, 'W', o.W, 'B', o.B, 'n', o.n, 'from', o.wt[0] ? (o.wt[0] - pre).toFixed(2) : '-') }
for (const f of [82.41, 110, 196, 329.63]) for (const db of [15, 25, 35]) {
  const x = mk(4, f, (k, t) => dB(-(k % 2 ? db : 3) * t))
  for (const at of [0.8, 1, 1.2, 1.4, 1.6, 2]) for (const len of [0.05, 0.5]) {
    const a = (pre + at) * 1000
    for (const kind of ['null', 'skip']) show(`${kind} f ${f} odd ${db} at ${at} for ${len}`, S.judge(run(x, { ev: (ms) => (ms > a && ms < a + len * 1000 ? kind : undefined) }), [[pre, 99, f]]))
  }
}
console.log('--- fades at frame rates')
for (const f of [75, 110, 196, 440]) for (const db of [20, 40, 70, 100]) for (const fps of [5, 8, 10, 12, 20, 30, 60, 120]) show(`fps ${fps} f ${f} odd ${db}`, S.judge(run(mk(3, f, (k, t) => dB(-(k % 2 ? db : 3) * t)), { fps }), [[pre, 99, f]]))
console.log('--- octave drop after a raised note, noisy')
for (const f of [110, 150, 196]) for (const nz of [3e-5, 3e-3, 5e-3, 7e-3]) for (const odd of [-10, -14, -18, -22]) for (const lead of [0, -20, -24]) {
  // low onset (weak f) makes live read f; then pure octave above; then the low note
  const x = mk(4, f, (k, t) => (k % 2 ? dB(t < 0.3 ? lead : t < 1.6 ? -80 : odd) : 1), nz)
  const tr = run(x), a = S.judge(tr, [[pre + 0.4, pre + 1.6, 2 * f]]), b = S.judge(tr, [[pre + 1.6, 99, f]])
  if (b.W > b.B) console.log(`f ${f} noise ${nz} odd ${odd} lead ${lead}: 1st W ${a.W} B ${a.B}; 2nd W ${b.W} B ${b.B} live ${b.liveBad} n ${b.n}`)
}
