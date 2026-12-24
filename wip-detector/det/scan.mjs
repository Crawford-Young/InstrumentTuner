// per variant: mean wrong over groups, runs worse than live, groups worse
import {read,live,table} from './rules.mjs';import * as U from './up.mjs'
const [f,...v]=process.argv.slice(2),C=read(f.split(',')),t={live};v.forEach(s=>{const n=s.split('{')[0];t[s]=U[n]({clean:.2,base:.003,rel:1,cap:.015,near:.05,clear:1,...JSON.parse(s.slice(n.length)||'{}')})});const T=table(C,t),G=Object.keys(T)
for(const w in t){let s=0,W=0,L=0;const bad=[];for(const g of G){const q=T[g][w],l=T[g].live;s+=q.bad/q.n;let c=0;q.r.forEach((x,i)=>{if(x>l.r[i]+.005)c++});W+=c;if(q.bad>l.bad)bad.push(g+' +'+(q.bad-l.bad))}console.log(w.padEnd(52),(100*s/G.length).toFixed(2),'W'+W,bad.join('; '))}
