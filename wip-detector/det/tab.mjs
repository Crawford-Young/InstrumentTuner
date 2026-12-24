import {read,live,table} from './rules.mjs';import {repo} from './up.mjs'
const C=read(process.argv[2].split(',')),T=table(C,{live,repo:repo()});for(const g in T){const l=T[g].live,r=T[g].repo;let w=0;r.r.forEach((x,i)=>{if(x>l.r[i]+1e-9)w++});console.log(`| ${g} | ${l.r.length} | ${(100*l.bad/l.n).toFixed(1)} | ${(100*r.bad/r.n).toFixed(1)}${r.bad>l.bad?' WORSE':''} | ${w} |`)}
