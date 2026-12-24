// how exact must the room be? one reflection (delay in half-periods, gain) and simple high-pass
import * as S from './sim.mjs'
const k=process.argv[2],r=+(process.argv[3]??1),f=S.hz(k)*r,b=S.resample(S.cut(S.load(k),2*r),r)
const go=(name,y)=>{let p=0;for(const v of y)p=Math.max(p,Math.abs(v));y=y.map(v=>v*.2/p);const x=S.noise(S.pad(y,S.N+2000),2e-4),o=S.judge(S.run(x),[[(S.N+2000)/S.SR,99,f]]);console.log(name.padEnd(28),'live wrong',o.liveBad,'new wrong',o.liveBad-o.B+o.W,'of',o.n,'flips',o.fl,o.fn)}
go('plain',b)
for(const h of[150,250,400])go('hp4 '+h,S.hp(S.hp(b,h),h))
for(const h of[0,200])for(const g of[.95,.9,.8,.7,.6,.5])for(const d of[1,.95,1.05,.9])if(d===1||g>.75){let y=S.echo(b,S.SR/f/2*d,g);if(h)y=S.hp(S.hp(y,h),h);go(`echo g=${g} d=${d}T/2 hp=${h}`,y)}
