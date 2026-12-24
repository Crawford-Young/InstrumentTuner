// fps sweep: fading / late partials and recordings at low and jittered rates; tab hidden and return; start mid-note
import * as S from './sim.mjs';import{multi}from'./multi.mjs'
const [sh,ns]=process.argv.slice(2).map(Number)
const tot={}
const rec=(key,o,info)=>{const t=tot[key]??={runs:0,n:0,live:0,W:0,B:0,worse:0};t.runs++;t.n+=o.n;t.live+=o.liveBad;t.W+=o.W;t.B+=o.B;if(o.W>o.B){t.worse++;console.log(JSON.stringify({key,...info,W:o.W,B:o.B,n:o.n,wt:[o.wt[0],o.wt.at(-1)]}))}}
S.files.forEach((k,i)=>{if(i%ns!==sh)return;const f=S.hz(k);if(f<66||f>2000)return
 const s=S.load(k)
 // hidden from 0.6 s before the re-attack; the note is attacked again while hidden and seen at 40, 90, 150 ms
 const y0=new Float32Array(S.N+5*S.SR|0);const on=S.N/S.SR,re=on+2.5
 const add=(s,at,len)=>{const a=Math.round(at*S.SR),n=Math.min(s.length,len*S.SR|0);for(let i=0;i<n&&a+i<y0.length;i++)y0[a+i]+=s[i]*Math.min(1,(n-i)/600)}
 add(s,on,1.2);add(s,re,2);const y=S.noise(y0,2e-4)
 const H=[0,.06,.12,.17,.22],M=[.06,.17,.3]
 const hs=[...H.map(see=>({ev:ms=>ms/1000>on+1.1&&ms/1000<re+see?'skip':undefined})),...M.map(see=>({ev:ms=>ms/1000<re+see?'null':undefined}))]
 multi(y,hs).forEach((tr,j)=>rec(j<5?'hidden'+H[j]:'micstart'+M[j-5],S.judge(tr,[[re,99,f]]),{k}))
})
console.log('TOTAL',JSON.stringify(tot))
