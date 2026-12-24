import {read,live,table} from './rules.mjs';import {liveRaw,Hist} from './analyse.mjs';import {raiseOctave} from '/tmp/wt-det/src/lib/pitch.ts'
const cents=(a,b)=>Math.abs(1200*Math.log2(a/b))
// lock N: a reading shown unraised for N frames in a row is not raised while it stays the same
// persist P: raise only after P frames in a row asked for it
const mk=({lock=1e9,persist=1,rel=1e9})=>c=>{const H=new Hist;let same=0,last=null,ask=0;return c.t.map((t,i)=>{const r=H.push(liveRaw(c.fr[i],c.sr,H.prev));if(r===null){if(c.fr[i].c===null)H.prev=null;last=null;same=0;ask=0;return[t,null]}
 const m=c.fr[i].m||[],d=[];for(let j=0;j<m.length;j+=2)d.push({lag:m[j],depth:m[j+1]});const u=raiseOctave(r,d,c.sr);
 if(last===null||cents(r,last)>50){same=0;ask=0}last=r
 if(u===r){same++;ask=0;return[t,r]}
 ask++;if(same>=lock||ask<persist)return[t,r];return[t,u]})}
const V={live,now:mk({}),lock20:mk({lock:20}),lock30:mk({lock:30}),lock45:mk({lock:45}),lock60:mk({lock:60}),p4:mk({persist:4}),p8:mk({persist:8})}
const T=table(read(process.argv.slice(2)),V)
console.log('group'.padEnd(32),Object.keys(V).join(' | '))
for(const g in T)console.log(g.padEnd(32),Object.keys(V).map(k=>{const q=T[g][k];let w=0;q.r.forEach((x,i)=>{if(x>T[g].live.r[i]+1e-9)w++});return (100*q.bad/q.n).toFixed(1)+(k==='live'?'':'('+w+')')}).join(' | '))
