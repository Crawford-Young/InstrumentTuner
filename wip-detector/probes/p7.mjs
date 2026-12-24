// real recordings, phone-like filters, at 60/30/20/15 fps. args shard nshards
import * as S from './sim.mjs';import{multi}from'./multi.mjs'
const [sh,ns]=process.argv.slice(2).map(Number),tot={}
S.files.forEach((k,i)=>{if(i%ns!==sh)return
 for(const r of[1,.7]){const f=S.hz(k)*r;if(f<66||f>2000)continue;const b=S.resample(S.cut(S.load(k),2.8*r+.05),r)
  for(const[n,g]of[['plain',x=>x],['hp150',x=>S.hp(S.hp(x,150),150)],['hp250',x=>S.hp(S.hp(x,250),250)],['hp400+bump',x=>S.peak(S.hp(S.hp(x,400),400),500,6,1)]]){
   let y=g(b),p=0;for(const v of y)p=Math.max(p,Math.abs(v));y=y.map(v=>v*.2/p);const x=S.noise(S.pad(y,S.N+2000),2e-4)
   const fps=[60,30,30,20,15,15];multi(x,[{div:1},{div:2},{div:2,off:1},{div:3},{div:4},{div:4,off:2}]).forEach((tr,j)=>{const o=S.judge(tr,[[(S.N+2000)/S.SR,99,f]]),t=tot[n+'@'+fps[j]]??={runs:0,n:0,live:0,W:0,B:0,worse:0};t.runs++;t.n+=o.n;t.live+=o.liveBad;t.W+=o.W;t.B+=o.B
    if(o.W>o.B){t.worse++;console.log(JSON.stringify({k,r,n,fps:fps[j],f:+f.toFixed(1),W:o.W,B:o.B,liveBad:o.liveBad,of:o.n,wt:[o.wt[0],o.wt.at(-1)]}))}})}}})
console.log('TOTAL',JSON.stringify(tot))
