import {readFileSync,writeFileSync} from 'node:fs'
let s=readFileSync(new URL('pitch.ts',import.meta.url),'utf8')
const a=s.indexOf('    let diff = 0\n    for (let i = 0'),b=s.indexOf('    runningSum += diff',a)
if(a<0||b<0)throw 1
s=s.slice(0,a)+'    const diff = FAST.D![tau]\n'+s.slice(b)
s='export const FAST: {D: Float64Array | null} = {D: null}\n'+s
writeFileSync(new URL('fastpitch.ts',import.meta.url),s)
