import {read} from './rules.mjs';import {mk,live} from './mem.mjs'
const o={near:.2,n:20,keep:.1,ratio:1.4,sticky:.1}
for(const f of [0,1,2].map(i=>`c/new-${i}.v8`))for(const c of read([f])){if(c.g!=='same note after silence'||!/harmonium_(A2|C3|G2)/.test(c.id))continue;const a=live(c),b=mk(o)(c),z=c.tg[0];console.log('\n'+c.id,'true',z[2].toFixed(0),'judged from',z[0].toFixed(2))
 let p='';c.t.forEach((t,i)=>{if(t<z[0]-.35||t>z[0]+.1)return;const L=a[i][1]?c.sr/a[i][1]:0,m=c.fr[i].m||[],s=[1,2,3,4].map(d=>{let v=null;for(let j=0;j<m.length;j+=2)if(Math.abs(m[j]*d/L-1)<.03)v=v===null?m[j+1]:Math.min(v,m[j+1]);return v===null?'-':v.toFixed(4)}).join(' ');console.log((t-z[0]).toFixed(3),a[i][1]?.toFixed(0),b[i][1]?.toFixed(0),s)})}
