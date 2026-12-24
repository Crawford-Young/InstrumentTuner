import {readPitch,raiseOctave} from '/tmp/wt-det/src/lib/pitch.ts';import {detectPitchYIN} from './live.ts'
const b=Float32Array.from({length:8192},(_,i)=>[1,.8,.5,.3].reduce((s,a,k)=>s+a*Math.sin(2*Math.PI*110*(k+1)*i/44100+k),0)*.1)
const A=()=>detectPitchYIN(b,44100,110),B=()=>{const r=readPitch(b,44100,110);return raiseOctave(r.freq,r.dips,44100)},t={A:[],B:[]}
for(let i=0;i<240;i++)for(const [n,f] of i%2?[['A',A],['B',B]]:[['B',B],['A',A]]){const s=performance.now();f();if(i>40)t[n].push(performance.now()-s)}
const m=a=>a.sort((x,y)=>x-y)[a.length>>1].toFixed(3);console.log('median ms live',m(t.A),'new',m(t.B))
