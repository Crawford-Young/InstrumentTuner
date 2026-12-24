import {readPitch} from '/tmp/wt-det/src/lib/pitch.ts'
const m=f=>Float32Array.from({length:8192},(_,i)=>.8*Math.sin(2*Math.PI*f*i/44100))
console.log(readPitch(m(220),44100).freq,readPitch(m(220),44100,220).freq,readPitch(m(293.66),44100,220).freq)
