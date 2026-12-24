import * as S from './sim.mjs'
import {spawnSync} from 'node:child_process'
import {readPitch as rpF,FAST} from './fastpitch.ts'
const{A,M,N,SR}=S,BIN=new URL('d',import.meta.url).pathname
// one pass at base fps; hooks = [{div, off, ev}] step every div-th frame; ev(ms) as in sim.run, per hook
export function multi(x,hooks,base=60){const r=spawnSync(BIN,[String(base)],{input:Buffer.from(x.buffer,x.byteOffset,x.byteLength),maxBuffer:1<<30});if(r.status!==0)throw r.error??r.status
 const o=r.stdout,DD=new Float64Array(o.buffer.slice(o.byteOffset,o.byteOffset+o.byteLength)),hs=hooks.map(h=>({...h,H:S.hook(),out:[]}))
 for(let q=0;q*(M+1)<DD.length;q++){const e=Math.round(N+q*SR/base),ms=e/SR*1000;FAST.D=DD.subarray(q*(M+1),(q+1)*(M+1));const buf=x.subarray(e-N,e)
  for(const h of hs){if((q+(h.off??0))%(h.div??1))continue;const k=h.ev?.(ms);if(k==='skip')continue
   if(k==='null'){h.H.step(null,ms);h.out.push([e/SR,null,null,1]);continue}
   h.out.push([e/SR,...h.H.step(p=>rpF(buf,SR,p),ms)])}}
 return hs.map(h=>h.out)}
export const run=(x,{fps=60,ev}={})=>multi(x,[{ev}],fps)[0]
