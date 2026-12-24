// per-frame cost of the real functions, old vs new
import * as S from './sim.mjs'
import {readPitch} from './pitch.ts'
import {detectPitchYIN as live} from './livepitch.ts'
import {NEW_NOTE,followOctave} from './octave.ts'
const x=S.load('samples/guitar-acoustic_A2'),bufs=Array.from({length:40},(_,i)=>x.slice(3000+i*735,3000+i*735+8192))
const L=[],Nw=[],O=[];for(let r=0;r<12;r++)for(const b of bufs){let t=process.cpuUsage().user,p=performance.now();live(b,44100,110);L.push(performance.now()-p);p=performance.now();const q=readPitch(b,44100,110);Nw.push(performance.now()-p);p=performance.now();followOctave(NEW_NOTE,110,q.dips,44100,0);O.push(performance.now()-p)}
const m=a=>a.slice(80).sort((p,q)=>p-q)[(a.length-80)>>1].toFixed(3);console.log('median ms live',m(L),'readPitch',m(Nw),'followOctave',m(O))
