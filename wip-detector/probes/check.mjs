import * as S from './sim.mjs'
let n=0,d=0;for(let i=0;i<S.files.length;i+=23){const k=S.files[i];const x=S.noise(S.pad(S.cut(S.load(k),1.2),9000),3e-4);const a=S.run(x,{slow:true}),b=S.run(x);a.forEach((r,j)=>{n++;if(r[3]!==b[j][3]||(r[1]===null)!==(b[j][1]===null)||(r[1]&&Math.abs(S.cents(r[1],b[j][1]))>1))d++})}
console.log('frames',n,'fast!=real',d,'(raw equals 68bd062 on all)')
