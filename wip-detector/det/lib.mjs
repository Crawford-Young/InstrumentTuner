// Shared: seeded random, signal generators per group, frame analysis, judge.
import {readFileSync,readdirSync} from 'node:fs'
export function rng(seed){let s=(seed*7919)%2147483647||1;const u=()=>((s=(s*16807)%2147483647)/2147483647);for(let i=0;i<5;i++)u();return{u,g:()=>Math.sqrt(-2*Math.log(u()))*Math.cos(6.283185307*u()),pick:a=>a[Math.floor(u()*a.length)],r:(a,b)=>a+(b-a)*u()}}
export const S=[82.41,110,146.83,196,246.94,329.63],TAU=[2.5,2.2,1.8,1.5,1.3,1.1]
export const cents=(a,b)=>1200*Math.log2(a/b)
const TAUP=2*Math.PI
// spectra ------------------------------------------------
const sweepSpec=f=>f<200?[.4,1,.7,.45,.3,.2]:[1,.6,.35,.2,.1]
export const SPEC={
 guitar:R=>{const pos=R.r(.08,.43),h=R.r(.7,1.4);return Array.from({length:14},(_,i)=>{const k=i+1;return Math.abs(Math.sin(Math.PI*k*pos))/k**(1.3/h)*(.7+.6*R.u())+1e-4})},
 brass:R=>[.6,1,.9,.7,.5,.35,.2,.1].map(a=>a*10**(R.r(-4,4)/20)),
 violin:R=>[1,.7,.55,.4,.35,.25,.2,.12,.08].map(a=>a*10**(R.r(-6,6)/20)),
 flute:R=>[1,R.r(.2,1.4),R.r(.03,.4),R.r(.01,.15),.02],
 fixture:()=>[.51,.44,.33,.21,.09,.01,.08,.11,.11,.08],
}
// one decaying string; end = damped then (8 ms)
export function pluck(x,sr,R,f,t,a,{h,tau=1.5,B=6e-5,end,atk=.004,hf=.25,phase=true}={}){h??=SPEC.guitar(R);const nm=Math.hypot(...h),i0=Math.round(t*sr),i1=end===undefined?x.length:Math.min(x.length,Math.round((end+.05)*sr))
 h.forEach((c,j)=>{const k=j+1,fk=f*k*Math.sqrt((1+B*k*k)/(1+B)),ph=phase?TAUP*R.u():0;if(fk>sr/2)return;const w=TAUP*fk/sr,d=Math.exp(-(1+hf*j)/tau/sr);let e=.12*a*c/nm;for(let i=i0;i<i1;i++){const s=(i-i0)/sr;e*=d;const ov=end===undefined?0:i/sr-end;x[i]+=e*Math.min(1,s/atk)*(ov>0?Math.exp(-ov/.008):1)*Math.sin(w*(i-i0)+ph)}})}
// one sustained note
export function hold(x,sr,R,f,t,end,a,{h,atk=.03,rel=.03,vib=0}={}){const nm=Math.hypot(...h),i0=Math.round(t*sr),i1=Math.min(x.length,Math.round((end+rel)*sr));h.forEach((c,j)=>{const k=j+1;if(f*k>sr/2)return;let p=TAUP*R.u();const A=.12*a*c/nm;for(let i=i0;i<i1;i++){const s=i/sr-t,e=i/sr-end;p+=TAUP*f*k*(vib?2**(vib*Math.sin(34*s)/1200):1)/sr;x[i]+=A*Math.min(1,s/atk)*(e>0?1-e/rel:1)*Math.sin(p)}})}
export const noise=(x,R,l)=>{for(let i=0;i<x.length;i++)x[i]+=l*R.g()}
const pinkish=(x,R,l)=>{let y=0;for(let i=0;i<x.length;i++){y=.95*y+R.g();x[i]+=y*l*.31}}
const hum=(x,sr,R,f,l)=>{for(const[k,a]of[[1,1],[2,.5],[3,.6],[5,.3],[7,.15]]){const p=TAUP*R.u();for(let i=0;i<x.length;i++)x[i]+=l*a*Math.sin(TAUP*f*k*i/sr+p)}}
const nw=(sr,d)=>new Float32Array(Math.round(d*sr))
const midi=m=>440*2**((m-69)/12)
const det=(R,c)=>2**(R.r(-c,c)/1200)
// low-to-high, as in sweep/ringing-sweep.mjs
export function lowHigh(sr,seed,gap){let s=seed*7919;const r=()=>(s=(s*16807)%2147483647)/2147483647;for(let i=0;i<5;i++)r();const off=[0,-20,'rand'][(seed-1)%3],x=nw(sr,gap*6+1),tg=[]
 S.forEach((F,i)=>{const t0=.5+i*gap,f=F*2**((off==='rand'?r()*50-25:off)/1200),h=sweepSpec(f),nm=h.reduce((a,b)=>a+b);tg.push([t0+.35,t0+Math.min(gap,1.5),F,i])
  h.forEach((g,j)=>{const m=(j+1)*Math.sqrt(1+6e-5*(j+1)**2),ph=r()*6.283,w=TAUP*f*m/sr,d=Math.exp(-(1+.3*j)/TAU[i]/sr);let e=.35*g/nm;for(let n=Math.floor(t0*sr);n<x.length;n++){const t=n/sr-t0;x[n]+=e*Math.min(1,Math.max(0,t)/.004)*Math.sin(TAUP*f*m*t+ph);e*=d}})});return{x,tg}}
const voices=['guitar','brass','violin','flute']
export const GROUPS={
 'low to high 1.2 s':(sr,sd)=>lowHigh(sr,sd,1.2),'low to high 2 s':(sr,sd)=>lowHigh(sr,sd,2),'low to high 3 s':(sr,sd)=>lowHigh(sr,sd,3),
 'low to high, varied plucks':(sr,sd,R)=>{const gap=R.r(1.2,3.5),x=nw(sr,gap*6+1),tg=[];S.forEach((F,i)=>{const t=.5+i*gap;pluck(x,sr,R,F*det(R,25),t,R.r(.6,1.4),{tau:TAU[i]});tg.push([t+.35,t+Math.min(gap,1.5),F,i])});noise(x,R,.0003);return{x,tg}},
 'random order, ringing':(sr,sd,R)=>rnd(sr,R,.0003),'random order, ringing + noise':(sr,sd,R)=>rnd(sr,R,.004),
 'random order, sweep spectra':(sr,sd,R)=>rnd(sr,R,0,sweepSpec),
 'melody, guitar':(sr,sd,R)=>mel(sr,R,'guitar'),'melody, brass':(sr,sd,R)=>mel(sr,R,'brass'),'melody, violin':(sr,sd,R)=>mel(sr,R,'violin'),'melody, flute':(sr,sd,R)=>mel(sr,R,'flute'),
 'same string 4x, stopped':(sr,sd,R)=>same(sr,R,true),'same string 4x, ringing':(sr,sd,R)=>same(sr,R,false),
 'hum 50 Hz':(sr,sd,R)=>hm(sr,R,50),'hum 60 Hz':(sr,sd,R)=>hm(sr,R,60),
 'decaying into noise':(sr,sd,R)=>{const i=Math.floor(R.u()*6),x=nw(sr,5);pluck(x,sr,R,S[i],.3,1,{tau:R.r(.5,1.2)});noise(x,R,10**R.r(-3.5,-2.7));return{x,tg:[[.65,4.5,S[i],0]]}},
 'weak note':(sr,sd,R)=>{const i=Math.floor(R.u()*6),x=nw(sr,3.5);pluck(x,sr,R,S[i],.3,10**R.r(-1.8,-.8),{tau:TAU[i]});noise(x,R,.0005);return{x,tg:[[.65,3,S[i],0]]}},
 'weak fundamental':(sr,sd,R)=>{const i=Math.floor(R.u()*6),x=nw(sr,4),h=SPEC.guitar(R);h[0]*=10**(-R.r(6,24)/20);pluck(x,sr,R,S[i],.3,1,{h,tau:TAU[i]});noise(x,R,.0005);return{x,tg:[[.65,3.5,S[i],0]]}},
 ...Object.fromEntries(voices.map(v=>['single '+v+' E1..C7',(sr,sd,R)=>{const m=28+(sd*13)%69,F=midi(m),f=F*det(R,30),x=nw(sr,2.6);if(v==='guitar')pluck(x,sr,R,f,.3,1,{tau:Math.min(2.5,1.5*(200/f)**.5)});else hold(x,sr,R,f,.3,2.3,1,{h:SPEC[v](R),atk:R.pick([.003,.03,.08]),vib:v==='brass'?0:R.pick([0,0,12])});noise(x,R,.0003);return{x,tg:[[.6,2.2,F,0]]}}])),
 'fixture plucks, abrupt':(sr,sd,R)=>{const m=40+(sd*17)%45,F=midi(m),x=nw(sr,1.6);pluck(x,sr,R,F,.3,1,{h:SPEC.fixture(),tau:.8,hf:0,atk:1e-6});return{x,tg:[[.5,1.5,F,0]]}},
 'held, 2nd partial grows':(sr,sd,R)=>{const F=midi(R.r(48,84)|0),x=nw(sr,3.6),i0=Math.round(.3*sr),K=[1,1,.4,.15,.05],p=K.map(()=>TAUP*R.u()),a2=R.r(.1,.4),b2=R.r(.8,2),b3=R.r(.05,.5),t1=R.r(.8,1.3),d=R.r(.3,1.5);for(let i=i0;i<3.4*sr;i++){const t=i/sr,m=Math.min(1,Math.max(0,(t-t1)/d)),A=[1,a2+(b2-a2)*m,.03+b3*m,.01+.15*m,.05*m];const e=.06*Math.min(1,(t-.3)/.05);for(let k=0;k<5;k++)x[i]+=e*A[k]*Math.sin(TAUP*F*(k+1)*t+p[k])}noise(x,R,.0003);return{x,tg:[[.65,3.3,F,0]]}},
 'odd partials weak':(sr,sd,R)=>{const F=midi(R.r(40,80)|0),x=nw(sr,3.4),d=10**(-R.r(12,34)/20),h=Array.from({length:10},(_,j)=>(j%2?1:d)*10**(R.r(-4,4)/20)/(1+(j>>1)));if(sd%2)hold(x,sr,R,F,.3,3,1,{h,atk:R.r(.005,.05)});else pluck(x,sr,R,F,.3,1,{h,tau:R.r(.8,2)});noise(x,R,.0003);return{x,tg:[[.65,2.9,F,0]]}},
 'slow retuning':(sr,sd,R)=>{const i=Math.floor(R.u()*6),x=nw(sr,4),h=SPEC.guitar(R),c=R.r(-150,150),nm=Math.hypot(...h),f0=S[i]*2**(-c/1200);h.forEach((a,j)=>{let p=TAUP*R.u();for(let n=Math.round(.3*sr);n<x.length;n++){const t=n/sr-.3,f=f0*2**(c*Math.min(1,t/2.5)/1200);p+=TAUP*f*(j+1)/sr;x[n]+=.12*a/nm*Math.exp(-t*(1+.2*j)/2.5)*Math.sin(p)}});noise(x,R,.0003);const tg=[];for(let q=0;q<25;q++)tg.push([.65+q*.1,.75+q*.1,f0*2**(c*(q*.1+.32)/2.5/1200),0]);return{x,tg}},
 'open chord then one string':(sr,sd,R)=>{const x=nw(sr,4.2),i=2+Math.floor(R.u()*4);[82.41,123.47,164.81,207.65,246.94,329.63].forEach((f,j)=>pluck(x,sr,R,f,.2+.015*j,.5,{tau:TAU[j]}));pluck(x,sr,R,S[i],2.2,1.5,{tau:TAU[i]});return{x,tg:[[2.55,3.7,S[i],0]]}},
 'low string over a higher one':(sr,sd,R)=>{const x=nw(sr,4),i=1+Math.floor(R.u()*5),j=Math.floor(R.u()*i),p=R.r(1,2.2);pluck(x,sr,R,S[i],.2,1,{tau:TAU[i]});pluck(x,sr,R,S[j],p,R.r(.6,1.4),{tau:TAU[j]});noise(x,R,.0003);return{x,tg:[[p+.35,p+1.5,S[j],0]]}},
}
function rnd(sr,R,nl,spec){const gap=R.r(1.2,3),x=nw(sr,gap*8+1),tg=[];let last=-1;for(let q=0;q<8;q++){let i;do i=Math.floor(R.u()*6);while(i===last);last=i;const t=.5+q*gap;pluck(x,sr,R,S[i]*det(R,25),t,R.r(.6,1.4),{tau:TAU[i],...(spec?{h:spec(S[i])}:{})});tg.push([t+.35,t+Math.min(gap,1.5),S[i],q])}if(nl)noise(x,R,nl);return{x,tg}}
function mel(sr,R,v){const n=8,x=nw(sr,n*.8+2),tg=[],lo={guitar:40,brass:54,violin:55,flute:60}[v];let t=.4,m=lo+12+Math.floor(R.u()*12);const h=SPEC[v](R);for(let q=0;q<n;q++){const d=R.r(.5,.9);m=Math.max(lo,Math.min(lo+36,m+R.pick([-12,-7,-5,-4,-3,-2,-1,1,2,3,4,5,7,12])));const F=midi(m);if(v==='guitar')pluck(x,sr,R,F,t,R.r(.6,1.4),{h,tau:Math.min(2.5,1.5*(200/F)**.5),end:t+d});else hold(x,sr,R,F,t,t+d-.03,R.r(.6,1.4),{h,atk:R.r(.005,.05)});tg.push([t+.3,t+d,F,q]);t+=d}noise(x,R,.0003);return{x,tg}}
function same(sr,R,stop){const i=Math.floor(R.u()*6),x=nw(sr,7),tg=[],f=S[i]*det(R,25);let t=.4;for(let q=0;q<4;q++){const d=R.r(1,2);pluck(x,sr,R,f,t,R.r(.25,1.4),{tau:TAU[i],...(stop?{end:t+d}:{})});tg.push([t+.3,Math.min(t+d,6.9),S[i],q]);t+=d}noise(x,R,.0003);return{x:x.subarray(0,Math.min(x.length,Math.round(t*sr))),tg}}
function hm(sr,R,f){const i=Math.floor(R.u()*6),x=nw(sr,3.6),l=10**R.r(-3,-1.9);pluck(x,sr,R,S[i],.5,R.r(.4,1.2),{tau:TAU[i]});hum(x,sr,R,f,l);noise(x,R,.0003);return{x,tg:[[.85,3.2,S[i],0]]}}
// real recordings (44.1 kHz) -------------------------------
const NI={C:0,Cs:1,D:2,Ds:3,E:4,F:5,Fs:6,G:7,Gs:8,A:9,As:10,B:11},cache={}
export const hz=k=>{const m=k.match(/_([A-Gs]+)(\d)/);return 440*2**((NI[m[1]]+12*(+m[2]-4)-9)/12)}
export const load=(d,k)=>cache[d+k]??=(()=>{const b=readFileSync(new URL(d+'/'+k+'.f32',import.meta.url));return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))})()
export const keys=(d,re)=>readdirSync(new URL(d,import.meta.url)).filter(f=>f.endsWith('.f32')&&re.test(f)).map(f=>f.slice(0,-4)).sort()
// real pluck list: [{k,t,g}] -> signal
export function mixReal(d,list,dur,nl=0){const x=nw(44100,dur);for(const{k,t,g}of list){const s=load(d,k),a=Math.round(t*44100);for(let j=0;j<s.length&&a+j<x.length;j++)x[a+j]+=s[j]*.25*g}if(nl)noise(x,rng(3),nl);return x}
export function*real(set){const O=['E2','A2','D3','G3','B3','E4'],D='samples'
 if(set==='replucks'){for(const k of keys(D,/^guitar/))for(const gap of[.8,1.3,1.8,2.3,2.7,3])for(const g of[.15,.25,.35,.5,.7,1,1.4])yield{g:'real: same string again (714)',x:mixReal(D,[{k,t:.05,g:1},{k,t:.05+gap,g}],gap+1),tg:[[.05+gap+.3,99,hz(k),0]],id:[k,gap,g].join(' ')}}
 if(set==='low2high')for(const p of['guitar-acoustic','guitar-nylon'])for(const gap of[1.2,1.5,2,2.5,3])for(let o=0;o<4;o++)yield{g:'real: low to high',x:mixReal(D,O.map((n,i)=>({k:p+'_'+n,t:.05+i*gap+o*.0043,g:1})),gap*6+.1),tg:O.map((n,i)=>[.05+i*gap+.35,.05+i*gap+Math.min(gap,1.5),hz(p+'_'+n),i]),id:p+' '+gap+' '+o}
 if(set==='pairs')for(const p of['guitar-acoustic','guitar-nylon']){const K=keys(D,new RegExp('^'+p));for(const a of K)for(const b of K)if(a!==b)for(const gap of[.7,1,2,2.7])for(const g of[.5,1])yield{g:'real: pair '+(hz(b)>hz(a)?'up':'down'),x:mixReal(D,[{k:a,t:.05,g:1},{k:b,t:.05+gap,g}],gap+1.55),tg:[[.05+gap+.3,99,hz(b),0]],id:[a,b,gap,g].join(' ')}}
 if(set==='horns')for(const p of['violin','trumpet']){const K=keys(D,new RegExp('^'+p));for(const a of K)for(const b of K)if(a!==b)for(const gap of[1,2])yield{g:'real: '+p+' over another',x:mixReal(D,[{k:a,t:.05,g:1},{k:b,t:.05+gap,g:1}],gap+1.55),tg:[[.05+gap+.3,99,hz(b),0]],id:[a,b,gap].join(' ')}}
 if(set==='triples')for(const p of['guitar-acoustic','guitar-nylon'])for(const gap of[.7,1,1.5,2,2.5])for(const g of[.3,.6,1])for(const a of O)for(const b of O)if(a!==b){const m=(q,G)=>({g:G,x:mixReal(D,q.map((n,i)=>({k:p+'_'+n,t:.05+i*gap,g:i===q.length-1?g:1})),gap*(q.length-1)+1.6),tg:[[.05+gap*(q.length-1)+.3,99,hz(p+'_'+q.at(-1)),0]],id:[p,...q,gap,g].join(' ')});yield m([a,b,a],'real: back to first string');if(O.indexOf(b)===O.indexOf(a)+1)yield m([a,b,b],'real: neighbour up, twice')}
 if(set==='alone')for(const[d,re]of[['samples',/./],['f32',/./]])for(const k of keys(d,re)){const f=hz(k);if(f<66||f>1900)continue;const s=load(d,k),n=Math.min(s.length,5*44100),x=new Float32Array(n+13230);let pk=0;for(let i=0;i<n;i++)pk=Math.max(pk,Math.abs(s[i]));for(let i=0;i<n;i++)x[i+10192]=s[i]*.3/pk;noise(x,rng(1),.0003);yield{g:'real: note alone',x,tg:[[10192/44100+.3,n/44100+.2,f,0]],id:k,tol:80}}
 if(set==='legato')for(const p of[...new Set(keys('f32',/./).map(k=>k.split('_')[0]))]){const K=keys('f32',new RegExp('^'+p+'_')).filter(k=>hz(k)>70&&hz(k)<1200),R=rng(p.length*31+p.charCodeAt(0));if(K.length<2)continue;for(let q=0;q<14;q++){const n=[R.pick(K),R.pick(K),R.pick(K)],x=nw(44100,4);n.forEach((k,i)=>{const s=load('f32',k);let e=0;const m=Math.min(s.length,132300);for(let j=0;j<m;j++)e+=s[j]*s[j];const c=.08/Math.sqrt(e/m)*R.r(.4,1.4),a=Math.round((.2+i*1.2)*44100);for(let j=0;j<1.2*44100&&j<s.length&&a+j<x.length;j++)x[a+j]+=c*s[j]*Math.min(1,(1.2*44100-j)/441)});noise(x,R,.0003);yield{g:'real: notes in turn',x,tg:n.map((k,i)=>[.2+i*1.2+.3,.2+i*1.2+1.18,hz(k),i]),id:n.join(' '),tol:80}}}
}
// judge a track [[t,f]...]: per target share wrong / none
export function judge(tr,tg,tol=60){const out=new Map();for(const[t0,t1,F,i]of tg){let o=out.get(i);if(!o)out.set(i,o={n:0,bad:0,nul:0});for(const[t,f]of tr)if(t>t0&&t<t1){o.n++;if(f===null)o.nul++;else if(Math.abs(cents(f,F))>tol)o.bad++}}return[...out.values()].filter(o=>o.n)}
export const med=a=>[...a].sort((p,q)=>p-q)[a.length>>1]
