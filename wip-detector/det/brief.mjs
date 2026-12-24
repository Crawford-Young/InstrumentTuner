// compact: per group wrong% for each variant, W=runs worse than live
import {read,live,table} from './rules.mjs';import * as U from './up.mjs'
const [f,...v]=process.argv.slice(2),t={live};v.forEach((s,i)=>{const n=s.split('{')[0],o=s.slice(n.length);t[n+' '+o]=U[n]({clean:.2,base:.003,rel:1,cap:.015,near:.05,...(o?JSON.parse(o):{})})});const T=table(read(f.split(',')),t),ws=Object.keys(t);ws.forEach((w,i)=>console.log(String.fromCharCode(65+i),w))
let sum=ws.map(()=>0),wr=ws.map(()=>0);for(const g in T){const l=T[g].live;console.log(g.padEnd(32),ws.map((w,j)=>{const q=T[g][w];let wo=0;q.r.forEach((v,i)=>{if(v>l.r[i]+.005)wo++});sum[j]+=q.bad/q.n;wr[j]+=wo;return (100*q.bad/q.n).toFixed(2).padStart(6)+'/'+String(q.runs).padEnd(3)+(wo?'W'+wo:'').padEnd(4)+(q.bad>l.bad?'<':' ')}).join(' '))}
console.log('mean'.padEnd(32),sum.map((s,j)=>(100*s/Object.keys(T).length).toFixed(2).padStart(6)+'     W'+String(wr[j]).padEnd(3)).join(' '))
