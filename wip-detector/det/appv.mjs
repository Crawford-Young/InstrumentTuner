import {read} from './rules.mjs';import {liveRaw,Hist} from './analyse.mjs';import {followOctave,NEW_NOTE} from './octave-copy.ts';import {run,live,mk} from './mem.mjs'
const app=c=>{const H=new Hist;let s=NEW_NOTE;return c.t.map((t,i)=>{const r=H.push(liveRaw(c.fr[i],c.sr,H.prev));if(r===null)return[t,null];const m=c.fr[i].m||[],d=[];for(let j=0;j<m.length;j+=2)d.push({lag:m[j],depth:m[j+1]});s=followOctave(s,r,d,c.sr);return[t,r*s.divisor]})}
run(process.argv.slice(2),{live,app,mem:mk({near:.2,n:20,keep:.1,ratio:1.4,sticky:.1})})
