import {read} from './rules.mjs';import {liveRaw,Hist} from './analyse.mjs';import {followOctave,NEW_NOTE} from './octave-copy.ts';import {run,live} from './mem.mjs'
const EARLY=+process.env.EARLY||0
const app=N=>c=>{if(EARLY&&!c.e){c.e=1;c.tg=c.tg.map(z=>[z[0]-EARLY,...z.slice(1)])}const H=new Hist;let s=NEW_NOTE,since=0;return c.t.map((t,i)=>{const r=H.push(liveRaw(c.fr[i],c.sr,H.prev));if(r===null){since=0;return[t,null]}since++;const m=c.fr[i].m||[],d=[];for(let j=0;j<m.length;j+=2)d.push({lag:m[j],depth:m[j+1]});const n=followOctave(s,r,d,c.sr);s=since<=N&&n.divisor>1?{...n,divisor:1}:n;return[t,r*s.divisor]})}
run(process.argv.slice(2),{live:c=>{app(0)(c);return live(c)},now:app(0),o8:app(8),o12:app(12),o16:app(16),o20:app(20)})
