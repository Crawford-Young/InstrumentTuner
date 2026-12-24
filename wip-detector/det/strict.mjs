import {read,live,table} from './rules.mjs';import {liveRaw,Hist} from './analyse.mjs';import {raiseOctave,P} from './pitchp.ts'
const mk=p=>c=>{Object.assign(P,p);const H=new Hist;return c.t.map((t,i)=>{const r=H.push(liveRaw(c.fr[i],c.sr,H.prev));if(r===null){if(c.fr[i].c===null)H.prev=null;return[t,null]}const m=c.fr[i].m||[],d=[];for(let j=0;j<m.length;j+=2)d.push({lag:m[j],depth:m[j+1]});return[t,raiseOctave(r,d,c.sr)]})}
const V={live};for(const [c,s,n] of [[.1,.003,.05],[.07,.003,.05],[.04,.003,.05],[.04,.002,.05],[.04,.0025,.05],[.03,.002,.05],[.02,.002,.05],[.04,.002,.03],[.04,.001,.05]])V[`${c}/${s}/${n}`]=mk({c,s,n})
const T=table(read(process.argv.slice(2)),V)
console.log('group'.padEnd(32),Object.keys(V).join(' | '))
for(const g in T)console.log(g.padEnd(32),Object.keys(V).map(k=>{const q=T[g][k];let w=0;q.r.forEach((x,i)=>{if(x>T[g].live.r[i]+1e-9)w++});return (100*q.bad/q.n).toFixed(1)+(k==='live'?'':'('+w+')')}).join(' | '))
