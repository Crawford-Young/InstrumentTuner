import {read} from './rules.mjs';import {liveRaw,Hist} from './analyse.mjs';import {followOctave,NEW_NOTE} from './octave-copy.ts';import {run,live} from './mem.mjs'
const EARLY=+process.env.EARLY||0
// wait counts frames since the shown reading settled on this note: after silence N, after a change of note M; a note already raised keeps its raise
const app=(N,M)=>c=>{if(EARLY&&!c.e){c.e=1;c.tg=c.tg.map(z=>[z[0]-EARLY,...z.slice(1)])}const H=new Hist;let s=NEW_NOTE,left=0,pr=null;return c.t.map((t,i)=>{const r=H.push(liveRaw(c.fr[i],c.sr,H.prev));if(r===null){left=N;pr=null;return[t,null]}
 if(pr!==null&&Math.abs(1200*Math.log2(r/pr))>80)left=Math.max(left,M);pr=r;const m=c.fr[i].m||[],d=[];for(let j=0;j<m.length;j+=2)d.push({lag:m[j],depth:m[j+1]});const n=followOctave(s,r,d,c.sr);if(left>0){left--;s=n.divisor>1?{...n,divisor:1}:n}else s=n;return[t,r*s.divisor]})}
run(process.argv.slice(2),{live:c=>{app(0,0)(c);return live(c)},now:app(0,0),s12:app(12,0),b4:app(12,4),b8:app(12,8),b12:app(12,12)})
