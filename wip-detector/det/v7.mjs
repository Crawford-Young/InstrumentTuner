import {run,mk,live} from './mem.mjs'
const f=(o)=>mk({near:.2,n:20,keep:.1,ratio:1.4,sticky:.1,...o});run(process.argv.slice(2),{live,'n5':f({n:5}),'n10':f({n:10}),'n20':f({}),'n40':f({n:40})})
