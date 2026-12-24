import {read,live,table,print} from './rules.mjs';import {liveRaw,Hist} from './analyse.mjs'
export function octaveUp(c,i,f,o){ // corrected f
 const m=c.fr[i].m;if(f===null||!m||!m.length)return f;const L=c.sr/f;let at=null;for(let j=0;j<m.length;j+=2)if(Math.abs(m[j]/L-1)<.03&&(at===null||m[j+1]<at))at=m[j+1];if(at===null||at>o.clean)return f
 for(let j=0;j<m.length;j+=2){const k=Math.round(L/m[j]);if(k<2)break;if(Math.abs(L/m[j]/k-1)<.03&&m[j+1]<=at+Math.min(o.cap??9,o.base+o.rel*at))return c.sr/m[j]}return f}
export const shadow=o=>c=>{const H=new Hist;return c.t.map((t,i)=>[t,octaveUp(c,i,H.push(liveRaw(c.fr[i],c.sr,H.prev)),o)])}
export const feed=o=>c=>{const H=new Hist;return c.t.map((t,i)=>[t,H.push(octaveUp(c,i,liveRaw(c.fr[i],c.sr,H.prev),o))])}
if(process.argv[1].endsWith('up.mjs')){const o={clean:.2,base:.003,rel:1,cap:.015};print(table(read(process.argv.slice(2)),{live,shadow:shadow(o),feed:feed(o)}))}
// odd multiples of the shorter lag vs the shown lag's multiples
export function octaveUp2(c,i,f,o){const m=c.fr[i].m;if(f===null||!m||!m.length)return f;const L=c.sr/f;let at=null;for(let j=0;j<m.length;j+=2)if(Math.abs(m[j]/L-1)<.03&&(at===null||m[j+1]<at))at=m[j+1];if(at===null||at>o.clean)return f
 const lim=at+Math.min(o.cap??9,o.base+o.rel*at)
 for(let j=0;j<m.length;j+=2){const T=m[j],k=Math.round(L/T);if(k<2)break;if(c.sr/T>(o.max??2200)||Math.abs(L/T/k-1)>=.03)continue
  if(m[j+1]<=lim)return c.sr/T
  if(m[j+1]>o.near)continue;for(let q=j+2;q<m.length;q+=2){const n=m[q]/T,r=Math.round(n);if(gcd(r,k)===1&&Math.abs(n-r)<.02*r**.5&&m[q+1]<=lim)return c.sr/T}}return f}
const gcd=(a,b)=>b?gcd(b,a%b):a
export const shadow2=o=>c=>{const H=new Hist;return c.t.map((t,i)=>{const r=H.push(liveRaw(c.fr[i],c.sr,H.prev));if(r===null&&o.clear)H.prev=null;return[t,octaveUp2(c,i,r,o)]})}
export const feed2=o=>c=>{const H=new Hist;return c.t.map((t,i)=>{const r=H.push(octaveUp2(c,i,liveRaw(c.fr[i],c.sr,H.prev),o));if(r===null&&o.clear)H.prev=null;return[t,r]})}
export const both=o=>c=>{const a=shadow2(o)(c),b=feed2(o)(c);return a.map(([t,f],i)=>[t,f===null?b[i][1]:b[i][1]===null?f:Math.max(f,b[i][1])])}
import {raiseOctave} from '/tmp/wt-det/src/lib/pitch.ts'
// the repo's own raiseOctave, after live's hook, previous reading cleared on silence
export const repo=()=>c=>{const H=new Hist;return c.t.map((t,i)=>{const r=H.push(liveRaw(c.fr[i],c.sr,H.prev));if(r===null){if(c.fr[i].c===null)H.prev=null;return[t,null]}const m=c.fr[i].m||[],d=[];for(let j=0;j<m.length;j+=2)d.push({lag:m[j],depth:m[j+1]});return[t,raiseOctave(r,d,c.sr)]})}
