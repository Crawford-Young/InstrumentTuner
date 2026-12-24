// two real notes in a row on one instrument. args: shard nshards fps
import * as S0 from './sim.mjs';import{run}from'./multi.mjs';const S={...S0,run}
const [sh,ns,fps]=process.argv.slice(2).map(Number)
const by={};for(const k of S.files){const f=S.hz(k);if(f<66||f>2000)continue;(by[k.slice(0,k.lastIndexOf('_'))]??=[]).push(k)}
const tot={};let c=0
const add=(x,s,at,len,g=1)=>{const a=Math.round(at*S.SR),n=Math.min(s.length,len*S.SR|0);for(let i=0;i<n&&a+i<x.length;i++)x[a+i]+=g*s[i]*Math.min(1,(n-i)/600)}
for(const[ins,K]of Object.entries(by))for(const a of K)for(const b of K){
 const d=Math.round(S.cents(S.hz(b),S.hz(a))/100);if(![0,-12,12,-19,-24,-7,5].includes(d))continue
 if(c++%ns!==sh)continue
 for(const gap of[0,.12,.3])for(const ring of[false,true]){if(ring&&gap!==.12)continue
  const g=gap===.3?.4:1
  const x0=new Float32Array(S.N+2.6*S.SR|0),t0=S.N/S.SR,d1=1,t1=t0+d1+(ring?0:gap)
  add(x0,S.load(a),t0,ring?2.6:d1);add(x0,S.load(b),t1,1.2,g);const x=S.noise(x0,2e-4)
  const tr=S.run(x,{fps}),o1=S.judge(tr,[[t0,t1,S.hz(a)]]),o=S.judge(tr,[[t1,t1+1.2,S.hz(b)]])
  const key=d+(ring?'ring':'gap'+gap),t=tot[key]??={runs:0,n:0,live:0,W:0,B:0,worse:0,worseBoth:0};t.runs++;t.n+=o.n;t.live+=o.liveBad;t.W+=o.W;t.B+=o.B
  if(o.W>o.B){t.worse++;const both=o.W+o1.W>o.B+o1.B;if(both)t.worseBoth++;console.log(JSON.stringify({a,b,gap,ring,g,W2:o.W,B2:o.B,W1:o1.W,B1:o1.B,both,on:+t1.toFixed(3),wt:[o.wt[0],o.wt.at(-1)]}))}
 }}
console.log('TOTAL',fps,JSON.stringify(tot))
