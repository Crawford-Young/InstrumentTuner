// the reviewer's cases, cached: full-length real notes, filtered ones, silence between notes, fading odd partials
import {keys,load,hz,rng,noise,hold,SPEC} from './lib.mjs';import {frame,ends} from './analyse.mjs';import {writeFileSync} from 'node:fs';import v8 from 'node:v8'
const sr=44100,[out,sh]=process.argv.slice(2),cases=[];let q=0
const add=(g,id,x,tg)=>{const es=ends(x.length,sr);cases.push({g,id,sr,tg,tol:80,t:es.map(e=>e/sr),fr:es.map(e=>frame(x.subarray(e-8192,e),sr))})}
const mine=()=>q++%3===+sh
const hp=(x,fc)=>{const a=1/(1+2*Math.PI*fc/sr);let y=0,p=0;return x.map(v=>{y=a*(y+v-p);p=v;return y})}
const notch=(x,f,r)=>{const w=2*Math.PI*f/sr,c=2*Math.cos(w);let x1=0,x2=0,y1=0,y2=0;return x.map(v=>{const y=v-c*x1+x2+r*c*y1-r*r*y2;x2=x1;x1=v;y2=y1;y1=y;return y})}
const pk=y=>{let m=0;for(const v of y)m=Math.max(m,Math.abs(v));return m}
const F={'full length':x=>x,'full length, thin mic':x=>hp(hp(x,150),260),'full length, weak 1st partial':(x,f)=>notch(x,f,.99)}
for(const d of['samples','f32'])for(const k of keys(d,/./)){const f=hz(k);if(f<66||f>1900)continue
 for(const n in F){if(!mine())continue;const y=F[n](load(d,k),f),p=pk(y),m=Math.min(y.length,10*sr),x=new Float32Array(m+10000);for(let i=0;i<m;i++)x[i+9000]=y[i]*.4/p;noise(x,rng(q),2e-4);add(n,k,x,[[9000/sr+.3,m/sr+.2,f,0]])}
 for(const[g1,g2]of[[.25,.12],[.08,.3],[.4,.4]]){if(!mine())continue;const s=load(d,k),x=new Float32Array(4*sr);const put=(t,l,g)=>{const a=Math.round(t*sr),n=Math.min(s.length,Math.round(l*sr)),p=pk(s.subarray(0,n));for(let i=0;i<n;i++)x[a+i]+=s[i]/p*g*Math.min(1,(n-i)/882)};put(.19,1.2,g1);const t0=2.41+(q%53)/3100;put(t0,1.5,g2);noise(x,rng(q),1e-4);add('same note after silence',k+' '+g1+' '+g2,x,[[t0+.3,t0+1.4,f,0]])}}
const K=keys('f32',/./).filter(k=>hz(k)>66&&hz(k)<1900),R0=rng(90210);for(let j=0;j<300;j++){const a=R0.pick(K),b=R0.pick(K),gap=R0.r(.2,1.5);if(!mine())continue;const x=new Float32Array(Math.round((gap+4.5)*sr));const put=(k,t,l)=>{const s=load('f32',k),n=Math.min(s.length,Math.round(l*sr)),p=pk(s.subarray(0,n)),o=Math.round(t*sr);for(let i=0;i<n;i++)x[o+i]+=s[i]/p*.3*Math.min(1,(n-i)/882)};put(a,.2,1);const t0=1.2+gap;put(b,t0,3);noise(x,rng(j),1e-4);add('other note after silence',[a,b,gap.toFixed(2)].join(' '),x,[[t0+.3,t0+2.9,hz(b),0]])}
for(let s=1;s<=240;s++){if(!mine())continue;const R=rng(s*2027+5),f=R.r(82,700),n=4*sr,x=new Float32Array(n),r=R.r(.4,3),ph=[...Array(12)].map(()=>6.28*R.u());for(let i=8200;i<n;i++){const t=(i-8200)/sr;for(let k=1;k<=12&&f*k<18000;k++)x[i]+=.1/k*Math.min(1,t/.01)*Math.exp(-t*(.3+(k%2?r:0)))*Math.sin(6.28318530718*f*k*t+ph[k-1])}noise(x,R,10**R.r(-4.5,-3));add('odd partials fade',s,x,[[.5,3.9,f,0]])}
for(let s=1;s<=90;s++){if(!mine())continue;const R=rng(s*2029+5),f=R.r(100,700),x=new Float32Array(6*sr);hold(x,sr,R,f,.2,6,1,{h:SPEC[['guitar','brass','violin','flute'].filter(z=>SPEC[z])[s%4]??'guitar'](R)});noise(x,R,R.r(.002,.02));add('steady tone in loud noise',s,x,[[.5,5.9,f,0]])}
writeFileSync(out,v8.serialize(cases));console.log(out,cases.length)
