import {read,live} from './rules.mjs'
const ids=['guitar-acoustic_C4 guitar-acoustic_A3 0.7 1','guitar-acoustic_E4 guitar-acoustic_A3 2 0.5','bass-electric_G3','guitar-acoustic E2 G3 E2 1 0.3']
const at={0:2.2,1:3.49,2:5.05,3:2.92}
for(const c of read(['c/real-a.v8','c/real-b.v8','c/real-c.v8'])){const k=ids.indexOf(c.id);if(k<0)continue;const i=c.t.findIndex(t=>t>=at[k]);const m=c.fr[i].m;console.log(c.g,c.id,c.t[i].toFixed(2),Array.from({length:m.length/2},(_,j)=>(c.sr/m[2*j]).toFixed(0)+':'+m[2*j+1].toFixed(4)).join(' '))}
