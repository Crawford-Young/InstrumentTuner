// Six guitar strings plucked low to high, all left ringing, 24 seeded runs with different pluck phases.
// node --experimental-strip-types ringing-sweep.mjs <live pitch.ts> <new pitch.ts> <sample rate> <gap s> <uneven timing 0|1>
// Prints, per string, how many runs show the wrong string for over a quarter of its time.
import {pathToFileURL} from 'node:url'
const [liveFile,newFile]=process.argv.slice(2,4),V=await import(pathToFileURL(liveFile)),F=await import(pathToFileURL(newFile))
const G={E2:82.41,A2:110,D3:146.83,G3:196,B3:246.94,E4:329.63},T={E2:2.5,A2:2.2,D3:1.8,G3:1.5,B3:1.3,E4:1.1},K=Object.keys(G)
const med=a=>[...a].sort((p,q)=>p-q)[a.length>>1]
function hp(x,sr){const w=2*Math.PI*80/sr,al=Math.sin(w)/(2*10**(1/20)),c=Math.cos(w),a0=1+al,b0=(1+c)/2/a0,b1=-(1+c)/a0,a1=-2*c/a0,a2=(1-al)/a0,y=new Float32Array(x.length);let x1=0,x2=0,y1=0,y2=0
 for(let i=0;i<x.length;i++){const v=b0*x[i]+b1*x1+b0*x2-a1*y1-a2*y2;x2=x1;x1=x[i];y2=y1;y1=v;y[i]=v}return y}
function make({sr,B,off,gap,phase,atk,seed=1,amp=0}){let s=seed*7919;const r=()=>(s=(s*16807)%2147483647)/2147483647;for(let i=0;i<5;i++)r()
 const x=new Float32Array(sr*(gap*6+1));K.forEach((k,i)=>{const t0=.5+i*gap,f=G[k]*2**((off==='rand'?r()*50-25:off)/1200),h=f<200?[.4,1,.7,.45,.3,.2]:[1,.6,.35,.2,.1],nm=h.reduce((a,b)=>a+b),a=1+amp*(r()*2-1)
  h.forEach((g,j)=>{const m=(j+1)*Math.sqrt(1+B*(j+1)**2),ph=phase?r()*6.283:0;for(let n=Math.floor(t0*sr);n<x.length;n++){const t=n/sr-t0;x[n]+=a*.35*g/nm*Math.sin(2*Math.PI*f*m*t+ph)*Math.exp(-t*(1+.3*j)/T[k])*Math.min(1,t/.004)}})})
 return x}
const [sr,gap,jit]=process.argv.slice(4).map(Number),nn=r=>r?K.find(k=>Math.abs(1200*Math.log2(r/G[k]))<70)||r.toFixed(0):'-'
let s=99;const r=()=>(s=(s*16807)%2147483647)/2147483647
const score={live:K.map(()=>[]),fix:K.map(()=>[])},bad=[]
for(let i=0;i<24;i++){const seed=i+1,off=[0,-20,'rand'][i%3],x=make({sr,B:6e-5,off,gap,phase:1,seed}),z=hp(x,sr),sh=Math.floor(r()*sr/27)
 const times={live:60,fix:27};for(const w of ['live','fix']){let h=[],mem={current:null,before:null},prev=null;const H=w==='live'?7:3,tr=[]
  for(let e=8192+sh;e<=x.length;e+=sr/times[w]*(jit&&w==='fix'?.9+.6*r()*(r()<.15?2:.5):1)){const E=Math.floor(e/128)*128;if(E<8192)continue;const b=(w==='live'?x:z).subarray(E-8192,E),f=w==='live'?V.detectPitchYIN(b,sr,prev):F.detectPitchYIN(b,sr,mem)
   if(f!==null){const v=h.filter(q=>q!==null);if(v.length&&Math.abs(1200*Math.log2(f/med(v)))>800)h.length=0}h.push(f);if(h.length>H)h.shift();const v=h.filter(q=>q!==null),m=v.length?med(v):null;if(v.length)prev=m;tr.push([E/sr,m])}
  K.forEach((k,j)=>{const a=.5+j*gap,fr=tr.filter(([t])=>t>a+.35&&t<a+Math.min(gap,1.5));score[w][j].push(fr.filter(q=>nn(q[1])===k).length/fr.length)})}}
console.log(`${sr} Hz, ${gap} s apart${jit?', uneven timing':''}: strings wrong for over a quarter of the time, of 24 runs`);for(const w of ['live','fix'])console.log('  '+w.padEnd(5)+K.map((k,j)=>`${k} ${score[w][j].filter(v=>v<.75).length}`).join('  '))
