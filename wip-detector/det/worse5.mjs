import {read,live} from './rules.mjs';import {repo} from './up.mjs'
const R=repo(),w=(q,h,c)=>q&&Math.abs(1200*Math.log2(q/h[2]))>(c.tol||60)
for(const c of read(['c/real-a.v8','c/real-b.v8','c/real-c.v8'])){const L=live(c),B=R(c),bad=[];let l=0,b=0,n=0;c.t.forEach((t,i)=>{const h=c.tg.find(x=>t>x[0]&&t<x[1]);if(!h)return;n++;const a=w(L[i][1],h,c),q=w(B[i][1],h,c);l+=a;b+=q;if(q&&!a)bad.push(i)})
if(b>l)console.log(c.g,'|',c.id,'| frames',n,'live wrong',l,'new wrong',b,'|',bad.slice(0,12).map(i=>{const h=c.tg.find(x=>c.t[i]>x[0]&&c.t[i]<x[1]);return `${c.t[i].toFixed(2)}s want ${h[2].toFixed(0)} live ${L[i][1].toFixed(0)} new ${B[i][1].toFixed(0)}`}).join('; '))}
