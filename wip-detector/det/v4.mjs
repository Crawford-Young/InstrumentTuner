import {run,mk,live} from './mem.mjs'
const f=(ratio,persist,keep=.1)=>mk({near:.2,n:20,keep,ratio,persist});run(process.argv.slice(2),{live,'r1.5':f(1.5),'r2':f(2),'r3':f(3),'r5':f(5),'r2p3':f(2,3),'r3p6':f(3,6),'r2p10':f(2,10),'r3p10':f(3,10)})
