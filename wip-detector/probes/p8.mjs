// natural-pitch recordings of sustained instruments through one ordinary high-pass / phone band, 60 fps
import * as S from './sim.mjs';import{run}from'./multi.mjs'
const [sh,ns]=process.argv.slice(2).map(Number),tot={}
const K=S.files.filter(k=>/harmonium|organ|clarinet|sax|bassoon|horn|cello|trombone|flute/.test(k)&&S.hz(k)>=66&&S.hz(k)<2000)
K.forEach((k,i)=>{if(i%ns!==sh)return;const f=S.hz(k),b=S.cut(S.load(k),2)
 for(const o of[2,4])for(const h of[100,150,200,250,300,350,400,500])for(const l of[0,3400]){let y=S.hp(b,h);if(o===4)y=S.hp(y,h);if(l)y=S.lp(y,l);let p=0;for(const v of y)p=Math.max(p,Math.abs(v));y=y.map(v=>v*.2/p)
  const x=S.noise(S.pad(y,S.N+2000),2e-4),r=S.judge(run(x),[[(S.N+2000)/S.SR,99,f]]);const ins=k.split('/')[1].split('_')[0],t=tot[ins]??={runs:0,n:0,live:0,W:0,B:0,worse:0};t.runs++;t.n+=r.n;t.live+=r.liveBad;t.W+=r.W;t.B+=r.B;if(r.W>r.B){t.worse++;console.log(JSON.stringify({k,order:o,hp:h,lp:l,f:+f.toFixed(1),W:r.W,B:r.B,liveBad:r.liveBad,of:r.n,afterOnset:r.wt.length?[r.wt[0],r.wt.at(-1)].map(t=>+(t-(S.N+2000)/S.SR).toFixed(2)):0}))}}})
console.log('TOTAL',JSON.stringify(tot))
