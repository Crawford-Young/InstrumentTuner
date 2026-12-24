// The repo's own readPitch + raiseOctave with the hook's steps, frame by frame, against live's own file. No FFT copy.
import {GROUPS,rng,real} from './lib.mjs';import {Hist,ends} from './analyse.mjs';import {detectPitchYIN as L} from './live.ts';import {readPitch} from '/tmp/wt-det/src/lib/pitch.ts';import {holdNote,followOctave,NEW_NOTE,restartNote} from './octave-new.ts'
const sr=44100,[sh]=process.argv.slice(2).map(Number),T={};let q=0
function run(g,c,s){if(q++%3!==sh)return;const A=new Hist,B=new Hist,o=T[g]??={n:0,l:0,b:0,runs:0,worse:0};let l=0,b=0,st=NEW_NOTE;for(const e of ends(c.x.length,sr,.3)){const x=c.x.subarray(e-8192,e),h=c.tg.find(z=>e/sr>z[0]&&e/sr<z[1]);const p=A.push(L(x,sr,A.prev));const r=readPitch(x,sr,B.prev);let n=B.push(r.freq);const now=1000*e/sr;if(n===null)st=restartNote(st,now);else{st=r.freq===null?holdNote(st,now):followOctave(st,n,r.dips,sr,now);n*=st.divisor}if(!h)continue;o.n++;const w=f=>f!==null&&Math.abs(1200*Math.log2(f/h[2]))>(c.tol??60);l+=w(p);b+=w(n)}o.l+=l;o.b+=b;o.runs++;if(b>l)o.worse++}
for(const g in GROUPS)for(let s=5001;s<=5006;s++)run(g,GROUPS[g](sr,s,rng(s*37+11)))
for(const set of['low2high','horns','alone','legato','replucks','pairs']){let k=0;for(const c of real(set))if(k++%9===4)run(c.g,c)}
for(const g in T){const o=T[g];console.log(g+'\t'+[o.runs,o.n,o.l,o.b,o.worse].join('\t'))}
