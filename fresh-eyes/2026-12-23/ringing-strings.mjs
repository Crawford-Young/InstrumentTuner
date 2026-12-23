import * as N from './new.ts' // copy of the branch's src/lib/pitch.ts
import * as V from './live.ts' // copy of main's src/lib/pitch.ts
const G={E2:82.41,A2:110,D3:146.83,G3:196,B3:246.94,E4:329.63}
const TAU={E2:2.5,A2:2.2,D3:1.8,G3:1.5,B3:1.3,E4:1.1}
let sd=7;const rnd=()=>((sd=(sd*16807)%2147483647)/2147483647)*2-1
function render(notes,dur,sr){const n=Math.round(dur*sr),x=new Float32Array(n)
 for(const p of notes){const f=G[p.s]*2**((p.off||0)/1200),tau=TAU[p.s]*(p.tm||1),h=p.s[1]<3?[.4,1,.7,.45,.3,.2,.12,.08]:p.s<'E'&&0?[]:[1,.6,.35,.2,.1,.06],nm=h.reduce((a,b)=>a+b),B=6e-5
  h.forEach((g,k)=>{const m=(k+1),w=2*Math.PI*f*m*Math.sqrt(1+B*m*m)/sr,ph=rnd()*3.14
   for(let i=Math.round(p.t*sr);i<n;i++){const t=(i/sr)-p.t;if(p.end&&i/sr>p.end)break;x[i]+=.3*(p.a||1)*g/nm*Math.min(1,t/.004)*Math.exp(-t*(1+.3*k)/tau)*Math.sin(w*(t*sr)+ph)}})}
 for(let i=0;i<n;i++)x[i]+=.0002*rnd();return x}
function hp(x,sr){const w=2*Math.PI*80/sr,al=Math.sin(w)/(2*10**(1/20)),c=Math.cos(w),a0=1+al,b0=(1+c)/2/a0,b1=-(1+c)/a0,a1=-2*c/a0,a2=(1-al)/a0,y=new Float32Array(x.length);let x1=0,x2=0,y1=0,y2=0
 for(let i=0;i<x.length;i++){const v=b0*x[i]+b1*x1+b0*x2-a1*y1-a2*y2;x2=x1;x1=x[i];y2=y1;y1=v;y[i]=v}return y}
const med=a=>[...a].sort((p,q)=>p-q)[a.length>>1]
function track(which,x,sr){const out=[],step=Math.round(sr/(which==='new'?27:60)),H=which==='new'?3:7,z=which==='new'?hp(x,sr):x;let hist=[],mem={current:null},prev=null
 for(let e=8192;e<=x.length;e+=step){const b=z.subarray(e-8192,e);const f=which==='new'?N.detectPitchYIN(b,sr,mem):V.detectPitchYIN(b,sr,prev)
  if(f!==null){const v=hist.filter(q=>q!==null);if(v.length&&Math.abs(1200*Math.log2(f/med(v)))>800)hist.length=0}
  hist.push(f);if(hist.length>H)hist.shift();const v=hist.filter(q=>q!==null);const r=v.length?med(v):null;if(v.length)prev=r;out.push([e/sr,r])}return out}
export function score(notes,dur,sr=44100){const x=render(notes,dur,sr),res={}
 for(const w of ['new','live']){const tr=track(w,x,sr);res[w]=notes.map((p,i)=>{const end=notes[i+1]?.t??dur,f=G[p.s]*2**((p.off||0)/1200)
  const fr=tr.filter(([t])=>t>p.t+.3&&t<Math.min(end,p.t+2.5));const ok=fr.filter(([,r])=>r&&Math.abs(1200*Math.log2(r/f))<60).length
  const bad=fr.filter(([,r])=>r&&Math.abs(1200*Math.log2(r/f))>=60);const names={};bad.forEach(([,r])=>{const k=N.findClosestNote(r).note;names[k]=(names[k]||0)+1})
  return `${p.s}${p.off?(p.off>0?'+':'')+p.off:''}:${Math.round(100*ok/fr.length)}%${bad.length?'('+Object.entries(names).sort((a,b)=>b[1]-a[1])[0][0]+')':''}`}).join('  ')}return res}
const S=['E2','A2','D3','G3','B3','E4'],show=(l,r)=>console.log(l+'\n  new  '+r.new+'\n  live '+r.live)
console.log('% of time (0.3-2.5 s after pluck) showing the plucked string')
for(const gap of [2,4,6])for(const off of [0,-20])show(`low to high, all left ringing, ${gap}s apart, off ${off}`,score(S.map((s,i)=>({s,t:.2+i*gap,off})),.2+6*gap))
show('high to low 3s',score([...S].reverse().map((s,i)=>({s,t:.2+i*3,off:-15})),18.2))
show('low to high, previous muted, 3s',score(S.map((s,i)=>({s,t:.2+i*3,off:-15,end:.2+(i+1)*3})),18.2))
console.log('--- pairs, second plucked after gap; second string 15 cents flat')
for(const [a,b] of [['E2','A2'],['E2','D3'],['E2','G3'],['E2','B3'],['E2','E4'],['A2','D3'],['A2','E4'],['D3','G3'],['D3','E4'],['G3','B3'],['B3','E4']])for(const g of [1,3,5])show(`${a} then ${b} after ${g}s`,score([{s:a,t:.2},{s:b,t:.2+g,off:-15}],.2+g+2.6))
