// recordings through filters/rooms/resampling. args: shard nshards fps
import * as S0 from './sim.mjs';import{run}from'./multi.mjs';const S={...S0,run}
const [sh,ns,fps]=process.argv.slice(2).map(Number)
const T=(f)=>({
 plain:x=>x,
 hp300:x=>S.hp(S.hp(x,300),300),
 echoHalf:x=>S.echo(x,S.SR/f/2,.9),
 echoHalfHp:x=>S.hp(S.echo(x,S.SR/f/2,.8),200),
 peak2:x=>S.peak(S.hp(x,150),2*f,12,3),
 hp2f:x=>S.hp(S.hp(x,2*f,1.2),2*f,1.2),
 desk:x=>S.lp(S.echo(S.hp(x,120),97,.8),3500),
 lp2k:x=>S.lp(S.lp(x,2000),2000),
})
const tot={}
S.files.forEach((k,i)=>{if(i%ns!==sh)return
 for(const r of[1,.5,.75]){const f=S.hz(k)*r;if(f<66||f>2000)continue
  const b=S.resample(S.cut(S.load(k),2.4*r+.05),r)
  for(const[n,g]of Object.entries(T(f))){if(r!==1&&(n==='lp2k'||n==='hp300'))continue
   let y=g(b);let p=0;for(const v of y)p=Math.max(p,Math.abs(v));y=y.map(v=>v*.2/p)
   const x=S.noise(S.pad(y,S.N+2000,0),2e-4)
   const o=S.judge(S.run(x,{fps}),[[(S.N+2000)/S.SR,99,f]])
   const t=tot[n]??={runs:0,n:0,live:0,W:0,B:0,worse:0};t.runs++;t.n+=o.n;t.live+=o.liveBad;t.W+=o.W;t.B+=o.B
   if(o.W>o.B||o.PC>2||o.fn>o.fl+1){if(o.W>o.B)t.worse++;console.log(JSON.stringify({k,r,n,f:+f.toFixed(1),W:o.W,B:o.B,PC:o.PC,liveBad:o.liveBad,n_:o.n,fl:o.fl,fn:o.fn,wt:[o.wt[0],o.wt.at(-1)]}))}
  }}})
console.log('TOTAL',fps,JSON.stringify(tot))
