import {readFileSync,readdirSync} from 'node:fs'
import {readPitch as rp0} from './pitch.ts'
import {detectPitchYIN as livePitch} from './livepitch.ts'
import {readPitch as rpF,FAST} from './fastpitch.ts'
import {NEW_NOTE,followOctave,holdNote,restartNote} from './octave.ts'
export const SR=44100,N=8192,A=6000,M=678
export const cents=(a,b)=>1200*Math.log2(a/b)
const med=v=>{const s=[...v].sort((a,b)=>a-b);return s[Math.floor(s.length/2)]}
// exact port of the hook body; det(buf,prev)->{freq,dips}
export function hook(){let h=[],prev=null,oct=NEW_NOTE
 return{step(det,ms){ if(det===null){h=[];prev=null;oct={...NEW_NOTE,settled:oct.settled};return[null,null,1]}
  const{freq:raw,dips}=det(prev)
  if(raw!==null){const v=h.filter(f=>f!==null);if(v.length&&Math.abs(1200*Math.log2(raw/med(v)))>800)h.length=0}
  h.push(raw);if(h.length>7)h.shift()
  const v=h.filter(f=>f!==null)
  if(!v.length){oct=restartNote(oct,ms);return[null,null,1]}
  const s=med(v);prev=s;oct=raw===null?holdNote(oct,ms):followOctave(oct,s,dips,SR,ms)
  return[s,s*oct.divisor,oct.divisor]},get oct(){return oct}}}
// ends: list of sample indices (frame reads), or fps. gaps: fn(ms)->'skip'(tab hidden)|'null'(suspended)|undefined
export function run(x,{fps=60,slow=false,ev}={}){
 const H=hook(),out=[];let D=null,ps=-1,cnt=0
 for(let q=0;;q++){const e=Math.round(N+q*SR/fps);if(e>x.length)break
  const ms=e/SR*1000,k=ev?.(ms);if(k==='skip')continue
  if(k==='null'){H.step(null,ms);out.push([e/SR,null,null,1]);continue}
  const buf=x.subarray(e-N,e);let det
  if(slow)det=p=>{const r=rp0(buf,SR,p),l=livePitch(buf,SR,p);if(r.freq!==l)throw new Error('raw differs from live');return r}
  else{const s=e-A-M,hop=s-ps
   if(!D||hop>2500||cnt++>300){D=new Float64Array(M+1);cnt=0;for(let t=1;t<=M;t++){let d=0;for(let i=s;i<s+A;i++){const z=x[i]-x[i+t];d+=z*z}D[t]=d}}
   else for(let t=1;t<=M;t++){let d=D[t];for(let i=ps;i<s;i++){const z=x[i]-x[i+t],y=x[i+A]-x[i+A+t];d+=y*y-z*z}D[t]=d<0?0:d}
   ps=s;FAST.D=D;det=p=>rpF(buf,SR,p)}
  out.push([e/SR,...H.step(det,ms)])}
 return out}
// W: live right & new wrong; B: live wrong & new right; PC: both wrong, live right letter, new wrong letter; flips = changes of shown octave
const pc=(f,F)=>{let c=cents(f,F)%1200;c=(c+1800)%1200-600;return Math.abs(c)<=60}
export function judge(tr,tg,tol=60){const o={n:0,liveBad:0,W:0,B:0,PC:0,fl:0,fn:0,wt:[]};let pl,pn
 for(const[t,l,s]of tr)for(const[t0,t1,F]of tg)if(t>=t0&&t<t1){o.n++
  const L=l!==null&&Math.abs(cents(l,F))<=tol,S=s!==null&&Math.abs(cents(s,F))<=tol
  if(!L)o.liveBad++;if(L&&!S){o.W++;o.wt.push(+t.toFixed(3))}if(!L&&S)o.B++
  if(l!==null&&!L&&!S&&pc(l,F)&&!pc(s,F))o.PC++
  if(l&&pl&&Math.abs(cents(l,pl))>600)o.fl++;if(s&&pn&&Math.abs(cents(s,pn))>600)o.fn++;pl=l;pn=s}
 return o}
const R='/tmp/claude-0/s/914225448214/scratchpad/det/',NI={C:0,Cs:1,D:2,Ds:3,E:4,F:5,Fs:6,G:7,Gs:8,A:9,As:10,B:11}
export const hz=k=>{const m=k.match(/_([A-Gs]+)(\d)/);return 440*2**((NI[m[1]]+12*(+m[2]-4)-9)/12)}
export const files=['f32','samples'].flatMap(d=>readdirSync(R+d).filter(f=>f.endsWith('.f32')).map(f=>d+'/'+f.slice(0,-4)))
const C={};export const load=k=>C[k]??=(()=>{const b=readFileSync(R+k+'.f32');const x=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));let p=0;for(const v of x)p=Math.max(p,Math.abs(v));return x.map(v=>v*.3/p)})()
export const resample=(x,r)=>{const y=new Float32Array(Math.floor((x.length-1)/r));for(let i=0;i<y.length;i++){const p=i*r,j=p|0,a=p-j;y[i]=x[j]*(1-a)+x[j+1]*a}return y}
function bq(x,b0,b1,b2,a1,a2){let p=0,q=0,r=0,s=0;const y=new Float32Array(x.length);for(let i=0;i<x.length;i++){const v=x[i],w=b0*v+b1*p+b2*q-a1*r-a2*s;q=p;p=v;s=r;r=w;y[i]=w}return y}
export const hp=(x,f,Q=.707)=>{const w=2*Math.PI*f/SR,c=Math.cos(w),a=Math.sin(w)/2/Q,z=1+a;return bq(x,(1+c)/2/z,-(1+c)/z,(1+c)/2/z,-2*c/z,(1-a)/z)}
export const lp=(x,f,Q=.707)=>{const w=2*Math.PI*f/SR,c=Math.cos(w),a=Math.sin(w)/2/Q,z=1+a;return bq(x,(1-c)/2/z,(1-c)/z,(1-c)/2/z,-2*c/z,(1-a)/z)}
export const peak=(x,f,dB,Q)=>{const w=2*Math.PI*f/SR,c=Math.cos(w),a=Math.sin(w)/2/Q,G=10**(dB/40),z=1+a/G;return bq(x,(1+a*G)/z,-2*c/z,(1-a*G)/z,-2*c/z,(1-a/G)/z)}
export const echo=(x,d,g)=>{const y=x.slice(),n=Math.floor(d),a=d-n;for(let i=n+1;i<x.length;i++)y[i]+=g*(x[i-n]*(1-a)+x[i-n-1]*a);return y}
export const rnd=s=>()=>{s=(s+0x6d2b79f5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/2**32}
export const noise=(x,l,seed=1)=>{const r=rnd(seed);const y=x.slice();for(let i=0;i<y.length;i++)y[i]+=l*Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(6.283185*r());return y}
export const pad=(x,a,b=0)=>{const y=new Float32Array(x.length+a+b);y.set(x,a);return y}
export const cut=(x,s)=>x.subarray(0,Math.min(x.length,Math.round(s*SR)))
