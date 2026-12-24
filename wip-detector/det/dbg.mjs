import {readPitch} from '/tmp/wt-det/src/lib/pitch.ts';import {followOctave,NEW_NOTE} from './octave-copy.ts';import {Hist} from './analyse.mjs'
const sine=(f,a)=>Float32Array.from({length:8192},(_,i)=>a*Math.sin(2*Math.PI*f*i/44100))
const w=sine(220,.12).map((x,i)=>x+.8*Math.sin(2*Math.PI*440*i/44100));const H=new Hist;let s=NEW_NOTE
for(const [n,b] of [['220',sine(220,.8)],['440',sine(440,.8)],['weak',w]]){const p=H.prev,r=readPitch(b,44100,p),m=H.push(r.freq);s=followOctave(s,m,r.dips,44100);console.log(n,'prev',p,'raw',r.freq,'median',m,s,r.dips.slice(0,5).map(d=>d.lag.toFixed(2)+':'+d.depth.toFixed(5)).join(' '))}
