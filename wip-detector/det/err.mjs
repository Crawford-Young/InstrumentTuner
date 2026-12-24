import {read,live} from './rules.mjs';import {cents} from './lib.mjs'
const T={};for(const c of read(process.argv.slice(2))){const tr=live(c);const m=T[c.g]??={n:0};tr.forEach(([t,f],i)=>{const g=c.tg.find(q=>t>q[0]&&t<q[1]);if(!g)return;m.n++;if(f===null)return;const r=f/g[2];if(Math.abs(cents(r,1))<=(c.tol||60))return;let k='other';for(const[n,v]of[['1/2',.5],['1/3',1/3],['1/4',.25],['1/5',.2],['1/6',1/6],['2/3',2/3],['3/4',.75],['x2',2],['x3',3],['x4',4],['3/2',1.5]])if(Math.abs(cents(r,v))<60)k=n
 // best candidate near truth & near shown
 const C=c.fr[i].c;let a=9,b=9;for(let j=0;C&&j<C.length;j+=3){const q=c.sr/C[j];if(Math.abs(cents(q,g[2]))<60)a=Math.min(a,C[j+2]);if(Math.abs(cents(q,f))<60)b=Math.min(b,C[j+2])}
 const o=m[k]??=[];o.push([a,b])})}
const pc=(a,p)=>a.sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(p*a.length))]?.toFixed(3)
for(const g in T){console.log(g,T[g].n);for(const k in T[g])if(k!=='n'){const o=T[g][k],pr=o.filter(q=>q[0]<9);console.log('   ',k.padEnd(6),(100*o.length/T[g].n).toFixed(2)+'%','true pitch has a dip',(100*pr.length/o.length|0)+'%','its depth p10/50/90',pc(pr.map(q=>q[0]),.1),pc(pr.map(q=>q[0]),.5),pc(pr.map(q=>q[0]),.9),'shown',pc(o.map(q=>q[1]),.1),pc(o.map(q=>q[1]),.5),'true-shown p50/p90',pc(pr.map(q=>q[0]-q[1]),.5),pc(pr.map(q=>q[0]-q[1]),.9))}}
