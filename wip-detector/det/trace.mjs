import {read,live} from './rules.mjs';import * as U from './up.mjs'
const [f,g,id,o,from,to]=process.argv.slice(2),O={clean:.1,base:.003,rel:0,near:.05,clear:1,...JSON.parse(o)}
const c=read(f.split(',')).find(c=>c.g.includes(g)&&String(c.id)===id),L=live(c),B=U.feed2(O)(c);let last='';c.t.forEach((t,i)=>{if(t<+from||t>+to)return;const k=(L[i][1]?.toFixed(0)+'|'+B[i][1]?.toFixed(0));if(k!==last)console.log(t.toFixed(2),k,Array.from({length:Math.min(5,c.fr[i].m.length/2)},(_,j)=>(c.sr/c.fr[i].m[2*j]).toFixed(0)+':'+c.fr[i].m[2*j+1].toFixed(3)).join(' '));last=k})
