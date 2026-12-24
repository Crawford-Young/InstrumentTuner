import {read,live} from './rules.mjs';import * as U from './up.mjs'
const [f,o,re='.',max=99]=process.argv.slice(2),O={clean:.2,base:.003,rel:1,cap:.015,near:.2,...JSON.parse(o)};let k=0
const w=(q,h,c)=>q&&Math.abs(1200*Math.log2(q/h[2]))>(c.tol||60)
for(const c of read(f.split(','))){if(!new RegExp(re).test(c.g))continue;const L=live(c),B=U.repo()(c),bad=[];let l=0,b=0;c.t.forEach((t,i)=>{const h=c.tg.find(x=>t>x[0]&&t<x[1]);if(!h)return;const a=w(L[i][1],h,c),q=w(B[i][1],h,c);l+=a;b+=q;if(q&&!a)bad.push([i,h[2]])});if(b<=l+1||k++>=max)continue
 const [i,h]=bad[0];console.log(c.g,c.id,`live ${l} new ${b} | t ${c.t[i].toFixed(2)} want ${h.toFixed(0)} live ${L[i][1]?.toFixed(0)} new ${B[i][1].toFixed(0)}:`,Array.from({length:Math.min(6,c.fr[i].m.length/2)},(_,j)=>(c.sr/c.fr[i].m[2*j]).toFixed(0)+' '+c.fr[i].m[2*j+1].toFixed(3)).join(', '))}
