// synthetic: rooms on voices/strings; repeated notes whose odd partials come late; fast fades at low fps; low bass; vibrato/glide
import * as S0 from './sim.mjs';import{run}from'./multi.mjs';const S={...S0,run}
const [seed0,nseed]=process.argv.slice(2).map(Number)
const tot={}
const rec=(key,o,info)=>{const t=tot[key]??={runs:0,n:0,live:0,W:0,B:0,PC:0,worse:0};t.runs++;t.n+=o.n;t.live+=o.liveBad;t.W+=o.W;t.B+=o.B;t.PC+=o.PC;if(o.W>o.B||o.PC>2){t.worse++;console.log(JSON.stringify({key,...info,W:o.W,B:o.B,PC:o.PC,liveBad:o.liveBad,n:o.n,wt:[o.wt[0],o.wt.at(-1)]}))}}
const tone=(dur,f,amp,{vib=0,glide=0,on=0,R}={})=>{const x=new Float32Array(dur*S.SR|0),K=Math.min(24,Math.floor(12000/f));const ph=Array.from({length:K+1},()=>6.283*(R?R():0));for(let i=0;i<x.length;i++){const t=i/S.SR;if(t<on)continue;const g=f*2**((vib*Math.sin(34.5*t)+glide*t)/1200);for(let k=1;k<=K;k++){ph[k]+=6.283185307*g*k/S.SR;const a=amp(k,t-on,g);if(a)x[i]+=a*Math.sin(ph[k])}}return x}
const nrm=(x,l=.1)=>{let p=0;for(const v of x)p=Math.max(p,Math.abs(v));return x.map(v=>v*l/(p||1))}
const V={i:[280,2250],u:[310,870],o:[450,800],a:[730,1090],e:[400,2000]}
const res=(f,F,B)=>1/Math.hypot(1-(f/F)**2,f*B/F/F)
for(let sd=seed0;sd<seed0+nseed;sd++){const R=S.rnd(sd*7919),r=(a,b)=>a+(b-a)*R()
 const go=(key,x,f,on,info,fps=60)=>rec(key,S.judge(S.run(x,{fps}),[[on,99,f]]),info),pre=S.N/S.SR
 // voice, vowel, room, phone high-pass
 {const f=r(75,420),v='iuoae'[sd%5],vib=r(0,1)<.5?0:r(10,60),gl=r(0,1)<.6?0:r(-20,20),tilt=r(1.2,2.4);let x=tone(1.6,f,(k,t,g)=>k**-tilt*res(g*k,V[v][0],70)*res(g*k,V[v][1],100)*Math.min(1,t/.06),{vib,glide:0,R})
  const d=r(20,600),g=r(.4,.95),h=r(60,350);x=S.hp(S.echo(x,d,g),h);x=S.noise(S.pad(nrm(x),S.N),10**r(-4.5,-3));go('voice',x,f,pre,{sd,f:f|0,v,vib:vib|0,d:d|0,g:+g.toFixed(2),h:h|0})}
 // plucks: position near 1/3, high-pass, room
 {const f=r(75,330),pos=r(0,1)<.5?r(.3,.36):r(.1,.5),h=r(60,350),d=r(20,400),g=r(0,1)<.5?0:r(.4,.95),hf=r(.1,.6),tau=r(.4,2);let x=tone(2.2,f,(k,t)=>Math.abs(Math.sin(Math.PI*k*pos))/k**1.2*Math.exp(-t*(1+hf*(k-1))/tau)*Math.min(1,t/.004),{R});x=S.hp(S.hp(S.echo(x,d,g),h),h);x=S.noise(S.pad(nrm(x),S.N),10**r(-4.5,-3.3));go('pluck',x,f,pre,{sd,f:f|0,pos:+pos.toFixed(2),h:h|0,d:d|0,g:+g.toFixed(2),tau:+tau.toFixed(1)})}
 // the same note again, its odd partials late (slow bow, organ, accordion): normal note, silence, late one
 {const f=r(75,500),late=r(.05,.6),rise=r(.05,.3),gap=r(.2,.5),lo=r(.005,.1);const nm=(k,t)=>1/k*Math.min(1,t/.02);const a=tone(.9,f,nm,{R}),b=tone(1.6,f,(k,t)=>1/k*Math.min(1,t/.02)*(k%2?lo+(1-lo)*Math.min(1,Math.max(0,(t-late)/rise)):1),{R});const x=new Float32Array(S.N+(.9+gap+1.6)*S.SR|0);x.set(a.map((v,i)=>v*Math.min(1,(a.length-i)/800)),S.N);const at=S.N+((.9+gap)*S.SR|0);x.set(b.subarray(0,x.length-at),at);const y=S.noise(nrm(x),10**r(-4.5,-3.5));go('late odd',y,f,at/S.SR,{sd,f:f|0,late:+late.toFixed(2),rise:+rise.toFixed(2),gap:+gap.toFixed(2),lo:+lo.toFixed(3)})}
 // odd partials fade fast, at several frame rates
 {const f=r(75,400),dB=r(15,150),ev=r(2,20),o0=r(.3,2);const x0=tone(2,f,(k,t)=>(k%2?o0:1)/k*10**(-(k%2?dB:ev)*t/20)*Math.min(1,t/.005),{R});const x=S.noise(S.pad(nrm(x0),S.N),10**r(-5,-3.5));for(const fps of[10,15,20,30,60,120])go('fade fps'+fps,x,f,pre,{sd,f:f|0,dB:dB|0,ev:ev|0,o0:+o0.toFixed(1)},fps)}
 // bass under 65 Hz: count letters
 {const f=r(38,64),pos=r(.08,.3),tau=r(.8,3),h=r(30,250);let x=tone(2,f,(k,t)=>Math.abs(Math.sin(Math.PI*k*pos))/k**1.1*Math.exp(-t*(1+.25*(k-1))/tau)*Math.min(1,t/.005),{R});x=S.hp(x,h);x=S.noise(S.pad(nrm(x),S.N),10**r(-4.5,-3.3));go('bass<65',x,f,pre,{sd,f:+f.toFixed(1),pos:+pos.toFixed(2),h:h|0})}
}
console.log('TOTAL',JSON.stringify(tot))
