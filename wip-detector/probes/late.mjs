import * as S from './sim.mjs'
import { run } from './multi.mjs'
const TAU = 2*Math.PI, SR = S.SR, pre = S.N / SR
const note=(x,f,oddDb,at,len,g)=>{for(let i=Math.round((pre+at)*SR);i<x.length&&i<(pre+at+len)*SR;i++){const t=i/SR-pre-at;const e=Math.min(1,(at+len-(i/SR-pre))/.02);for(let k=1;k<=12;k++)x[i]+=g*e*(0.05/k)*Math.min(1,t/.005)*10**((-(k%2?oddDb:3)*t)/20)*Math.sin(TAU*k*f*t+k*k)}}
const mk=()=>new Float32Array(S.N+4*SR)
for(const[name,go] of Object.entries({
 'mic starts late':(f,db,r)=>{const x=mk();note(x,f,db,0,9,1);const at=r(1,2);const y=x.slice(Math.round(at*SR));return[y,[[pre,99,f]]]},
 'covered by a higher note':(f,db,r)=>{const x=mk();note(x,f,db,0,9,1);const end=r(1,2);note(x,f*2**(r(3,10)/12),3,.03,end,r(2,5));return[x,[[pre+end+.25,99,f]]]},
 'covered by a lower note':(f,db,r)=>{const x=mk();note(x,f,db,0,9,1);const end=r(1,2);note(x,f/2**(r(3,10)/12),3,.03,end,r(2,5));return[x,[[pre+end+.25,99,f]]]}})){
 const R=S.rnd(9),r=(a,b)=>a+(b-a)*R();let n=0,w=0,W=0,B=0
 for(const db of[25,35,45])for(let i=0;i<30;i++){const[x,tg]=go(r(80,330),db,r);const o=S.judge(run(S.noise(x,3e-5),{}),tg);n++;W+=o.W;B+=o.B;if(o.W>o.B)w++}
 console.log(name,'worse',w,'of',n,'frames only new wrong',W,'only live wrong',B)}
