// the repo's own "odd partials fade away" sound (196 Hz, odd 1,.5; even 1,.4 steady) with a faster fade, by frame rate
import * as S from './sim.mjs';import{run}from'./multi.mjs'
for(const tau of[.45,.3,.2,.15,.12,.1,.08,.06]){const n=S.N+2.5*S.SR|0,x=new Float32Array(n),w=6.283185307*196/S.SR;for(let i=S.N;i<n;i++){const j=i-S.N,e=Math.exp(-j/S.SR/tau);x[i]=.15*(e*(Math.sin(w*j)+.5*Math.sin(3*w*j))+Math.sin(2*w*j)+.4*Math.sin(4*w*j))}
 const y=S.noise(x,5e-5);console.log('odd decay time',tau,'s =',(8.686/tau).toFixed(0),'dB/s:',[120,60,30,20,15].map(fps=>{const o=S.judge(run(y,{fps}),[[S.N/S.SR+.3,99,196]]);return `${fps}fps live ${o.liveBad} new ${o.liveBad-o.B+o.W}/${o.n}`}).join('  '))}
