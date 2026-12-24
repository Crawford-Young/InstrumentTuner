import {run,mk,live} from './mem.mjs'
const f=(n,keep,hold,settle)=>mk({near:.2,n,keep,hold,settle});run(process.argv.slice(2),{live,'h4':f(15,.1,4),'h8':f(15,.1,8),'h15':f(15,.1,15),'h30':f(15,.1,30),'.01':f(15,.01),'h8s':f(15,.1,8,1),'h15s':f(15,.1,15,1)})
