import {read} from './rules.mjs';import {judge} from './lib.mjs';import {liveRaw,Hist} from './analyse.mjs';import {raiseOctave,P} from './pitchp.ts'
const cents=(a,b)=>Math.abs(1200*Math.log2(a/b))
const ds=(c,i)=>{const m=c.fr[i].m||[],d=[];for(let j=0;j<m.length;j+=2)d.push({lag:m[j],depth:m[j+1]});return d}
export const live=c=>{const H=new Hist;return c.t.map((t,i)=>[t,H.push(liveRaw(c.fr[i],c.sr,H.prev))])}
// near: a shorter period this close to repeating; n: frames it may stay near before the note counts as settled; keep: relaxed limit once raised
export const mk=o=>c=>{const H=new Hist;Object.assign(P,{c:.03,s:.002,n:.05},o.P);let cnt=0,up=0,last=null,hold=0,ask=0
 return c.t.map((t,i)=>{const r=H.push(liveRaw(c.fr[i],c.sr,H.prev));if(r===null){if(!o.sticky){cnt=0;up=0;last=null}return[t,null]}
 const d=ds(c,i),u=raiseOctave(r,d,c.sr),L=c.sr/r,full=Math.min(...d.filter(z=>Math.abs(z.lag/L-1)<.03).map(z=>z.depth));if(last!==null&&cents(r,last)>80){cnt=0;up=0}last=r
 if(o.n===undefined)return[t,u]
 const near=d.some(({lag,depth})=>{const k=Math.round(L/lag);return k>1&&Math.abs(L/lag/k-1)<.03&&depth<o.near})
 if(up){if(u!==r){hold=0;return[t,u]}if(o.keep&&++hold<=(o.hold??1e9)){const z=d.find(({lag,depth})=>Math.round(L/lag)===up&&Math.abs(L/lag/up-1)<.03&&depth<Math.min(o.keep,(o.ratio??1e9)*full+P.s));if(z)return[t,r*up]}if(!o.latch)up=0;if(o.settle)cnt=1e6;return[t,r]}
 if(u===r){ask=0;cnt=near?cnt+1:o.sticky&&!(full<=o.sticky)?cnt:0;return[t,r]}
 if(o.persist&&++ask<o.persist)return[t,r];if(cnt>o.n){cnt++;return[t,r]}
 up=Math.round(u/r);hold=0;return[t,u]})}
export function run(files,V){const T={};for(const f of files)for(const c of read([f])){const g=T[c.g]??={};let l;for(const k in V){const tr=V[k](c),js=judge(tr,c.tg,c.tol),q=g[k]??={bad:0,n:0,w:0,b:0,fl:0,fw:0};let bad=0,n=0,fl=0;for(const j of js){bad+=j.bad;n+=j.n}
  for(let i=1;i<tr.length;i++){const a=tr[i-1][1],b=tr[i][1];if(a!==null&&b!==null&&cents(a,b)>600&&c.tg.some(z=>tr[i][0]>z[0]&&tr[i][0]<z[1]))fl++}
  if(k==='live')l=[bad,fl];q.bad+=bad;q.n+=n;q.fl+=fl;q.w+=bad>l[0];q.b+=bad<l[0];q.fw+=fl>l[1]+1;if(process.env.SHOW===k&&(bad>l[0]||fl>l[1]+1))console.log('  ',c.g,c.id,'bad',l[0],bad,'of',n,'jumps',l[1],fl)}}
 console.log('group'.padEnd(30),Object.keys(V).join(' | '),' [wrong% (worse runs) jumps (runs with 2+ more jumps)]');const tot={};for(const g in T)console.log(g.padEnd(30),Object.keys(V).map(k=>{const q=T[g][k];(tot[k]??=[0,0]);tot[k][0]+=q.w;tot[k][1]+=q.fw;return `${(100*q.bad/q.n).toFixed(1)}(${q.w})${q.fl}(${q.fw})`}).join(' | '));console.log('TOTAL worse',Object.entries(tot).map(([k,v])=>k+' '+v).join(' | '))}
if(process.argv[1].endsWith('mem.mjs'))run(process.argv.slice(2),{live,now:mk({}),n12:mk({near:.1,n:12}),n20:mk({near:.1,n:20}),n20b:mk({near:.2,n:20}),n30:mk({near:.1,n:30}),n20k:mk({near:.1,n:20,keep:.1}),n20bk:mk({near:.2,n:20,keep:.1})})
