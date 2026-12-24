// one real note played 4 times, 0.6 s each, nothing/80/160/240 ms between; natural pitch; plain or 150 Hz high-pass (12 dB/oct)
import * as S from './sim.mjs';import{run}from'./multi.mjs'
const tot={};const on=S.N/S.SR
for(const k of S.files){const f=S.hz(k);if(f<66||f>2000||!/harmonium|organ|clarinet|sax|bassoon|horn|trombone|trumpet|flute|violin|cello/.test(k))continue
 for(const gap of[0,.08,.16,.24])for(const h of[0,150]){const d=.6,x0=new Float32Array(S.N+4*(d+gap)*S.SR|0),s=S.load(k);let a0=0;while(Math.abs(s[a0])<.01)a0++;a0=Math.max(0,a0-200)
  for(let q=0;q<4;q++){const a=S.N+Math.round(q*(d+gap)*S.SR),n=Math.min(s.length-a0,d*S.SR|0);for(let i=0;i<n;i++)x0[a+i]+=s[a0+i]*Math.min(1,(n-i)/600)}
  const x=S.noise(h?S.hp(x0,h):x0,2e-4),o=S.judge(run(x,{fps:60}),[[on,99,f]]),key=`gap${gap}${h?' hp':''}`,t=tot[key]??={runs:0,n:0,live:0,W:0,B:0,worse:0};t.runs++;t.n+=o.n;t.live+=o.liveBad;t.W+=o.W;t.B+=o.B
  if(o.W>o.B){t.worse++;console.log(JSON.stringify({k,f:+f.toFixed(1),gap,hp:h,W:o.W,B:o.B,liveBad:o.liveBad,of:o.n,flipsLive:o.fl,flipsNew:o.fn}))}}}
console.log('TOTAL',JSON.stringify(tot))
