import * as S from './sim.mjs';import{run}from'./multi.mjs'
let n=0,d=0,ta=0,tb=0;for(let i=3;i<S.files.length;i+=40){const x=S.noise(S.pad(S.cut(S.load(S.files[i]),1.2),9000),2e-4);let t=performance.now();const a=S.run(x,{slow:true});ta+=performance.now()-t;t=performance.now();const b=run(x);tb+=performance.now()-t;if(a.length!==b.length)throw 1;a.forEach((r,j)=>{n++;if(r[3]!==b[j][3]||(r[1]===null)!==(b[j][1]===null)||(r[1]&&Math.abs(S.cents(r[1],b[j][1]))>1))d++})}
console.log('frames',n,'fast!=real',d,ta|0,'ms ->',tb|0)
