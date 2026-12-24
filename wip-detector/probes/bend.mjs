// synthetic: a plucked note whose odd partials fade, then bent / retuned by `c` cents over `len` s from `at`
import * as S from '../rev-w/sim.mjs'
import { run } from '../rev-w/multi.mjs'
const TAU = 6.283185307, SR = S.SR, pre = S.N / SR, DUR = 4
const bend = (c, at, len) => (t) => c * Math.min(1, Math.max(0, (t - at) / len))
const mk = (f, oddDb, cents) => {
  const x = new Float32Array(S.N + DUR * SR), ph = new Float64Array(13)
  for (let i = S.N; i < x.length; i++) {
    const t = (i - S.N) / SR, g = f * 2 ** (cents(t) / 1200)
    for (let k = 1; k <= 12; k++) { ph[k] += (TAU * k * g) / SR; x[i] += (0.05 / k) * Math.min(1, t / 0.005) * 10 ** ((-(k % 2 ? oddDb : 3) * t) / 20) * Math.sin(ph[k] + k * k) }
  }
  return S.noise(x, 3e-5)
}
const truth = (f, cents) => { const o = []; for (let t = 0; t < DUR; t += 1 / 60) o.push([pre + t, pre + t + 1 / 60, f * 2 ** (cents(Math.max(0, t - 0.12)) / 1200)]); return o }
const show = (n, tr, tg) => { const o = S.judge(tr, tg, 150); console.log(n, 'liveWrong', o.liveBad, 'W', o.W, 'B', o.B, 'n', o.n, 'from', o.wt[0] ? (o.wt[0] - pre).toFixed(2) + ' s' : '-') }
for (const f of [82.41, 110, 196, 329.63]) for (const db of [15, 20, 30]) for (const [c, at, len] of [[0, 0, 1], [60, 1.2, 1], [100, 1.2, 1], [200, 1.2, 0.3], [200, 1.2, 1.5], [-200, 1.2, 1.5], [200, 0.1, 2]]) {
  const b = bend(c, at, len); show(`f ${f} odd ${db} dB/s bend ${c} c at ${at} over ${len} s:`, run(mk(f, db, b)), truth(f, b))
}
// exact run through the real readPitch (asserts raw === live) at 30 fps
const b = bend(200, 1.2, 0.3)
show('exact 30 fps f 196 odd 20 bend 200 at 1.2 over 0.3:', S.run(mk(196, 20, b), { fps: 30, slow: true }), truth(196, b))
