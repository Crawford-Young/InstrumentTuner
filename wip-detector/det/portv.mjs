import {read} from './rules.mjs';import {liveRaw,Hist} from './analyse.mjs';import {holdNote,followOctave,restartNote,NEW_NOTE} from './octave-v.ts';import {run} from './mem.mjs'
const EARLY=+process.env.EARLY||0,STEP=+process.env.STEP||1
const go=up=>c=>{if(!c.e){c.e=1;c.tg=c.tg.map(z=>[z[0]-EARLY,...z.slice(1)])}const H=new Hist;let s=NEW_NOTE;const out=[];c.t.forEach((t,i)=>{if(i%STEP)return;const raw=liveRaw(c.fr[i],c.sr,H.prev),r=H.push(raw),now=t*1000;if(r===null){s=restartNote(s,now);out.push([t,null]);return}const m=c.fr[i].m||[],d=[];for(let j=0;j<m.length;j+=2)d.push({lag:m[j],depth:m[j+1]});s=raw===null?holdNote(s,now):followOctave(s,r,d,c.sr,now);out.push([t,up?r*s.divisor:r])});return out}
run(process.argv.slice(2),{live:go(false),app:go(true)})
