// node cache.mjs <out> <sr> <seedFrom> <seedTo> <shard/of> [groupRegex]   — or: node cache.mjs <out> real <set,...>
import {GROUPS,rng,real} from './lib.mjs';import {frame,ends} from './analyse.mjs';import {writeFileSync} from 'node:fs';import v8 from 'node:v8'
const [out,A,B,C,sh='0/1',re='.']=process.argv.slice(2),cases=[]
const win=sr=>Math.round(6000/44100*sr)
function add(g,id,sr,{x,tg,tol},jseed,jit){const es=ends(x.length,sr,jseed.u(),jit),fr=es.map(e=>frame(x.subarray(e-8192,e),sr)),fw=sr===44100?null:es.map(e=>frame(x.subarray(e-8192,e),sr,win(sr)));cases.push({g,id,sr,tg,tol,t:es.map(e=>e/sr),fr,fw})}
if(A==='real'){for(const set of B.split(','))for(const c of real(set))add(c.g,c.id,44100,c,rng(cases.length+1),null)}
else{const sr=+A,[s,o]=sh.split('/').map(Number);let q=0;for(const g in GROUPS)if(new RegExp(re).test(g))for(let sd=+B;sd<=+C;sd++)if(q++%o===s){const J=rng(sd+777);add(g,sd,sr,GROUPS[g](sr,sd,rng(sd*31+g.length*1009)),J,sd%2?J.u:null)}}
writeFileSync(out,v8.serialize(cases));console.log(out,cases.length,'cases')
