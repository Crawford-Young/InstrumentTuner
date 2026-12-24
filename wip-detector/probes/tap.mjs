import * as S from './sim.mjs'
import { run } from './multi.mjs'
import { readPitch } from './pitch.ts'
import { detectPitchYIN } from './livepitch.ts'
import { NEW_NOTE, followOctave } from './octave.ts'
const TAU = 6.283185307, SR = S.SR, pre = S.N / SR
const mk = (f, oddDb, tapHz, lvl, at, dec) => {
  const x = new Float32Array(S.N + 3.6 * SR)
  for (let i = S.N; i < x.length; i++) { const t = (i - S.N) / SR; for (let k = 1; k <= 12; k++) x[i] += (0.05 / k) * Math.min(1, t / 0.005) * 10 ** ((-(k % 2 ? oddDb : 3) * t) / 20) * Math.sin(TAU * k * f * t + k * k) }
  if (lvl) { const i0 = S.N + ((at * SR) | 0); let e = 0; for (let i = i0 - 2000; i < i0; i++) e += x[i] ** 2 / 2000; for (let i = i0; i < x.length; i++) { const t = (i - i0) / SR; x[i] += lvl * Math.sqrt(2 * e) * Math.exp(-t / dec) * Math.min(1, t / 0.002) * Math.sin(TAU * tapHz * t) } }
  return S.noise(x, 3e-5)
}
const R = S.rnd(+(process.env.SEED??77)), r = (a, b) => a + (b - a) * R(); let n = 0, w = 0, W = 0
for (const db of [25, 35, 45]) { let c = 0; for (let i = 0; i < 250; i++) { const f = r(80, 330), t = r(80, 300), l = r(0.5, 3), o = S.judge(run(mk(f, db, t, l, r(1.3, 2), r(0.02, 0.08))), [[pre, 99, f]]); n++; if (o.W > o.B) { c++; W += o.W } } console.log('odd partials', db, 'dB/s: worse', c, 'of 25'); w += c }
console.log('all', w, 'of', n, 'frames', W)
