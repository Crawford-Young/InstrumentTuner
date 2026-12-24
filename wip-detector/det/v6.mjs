import {run,mk,live} from './mem.mjs'
const f=(o)=>mk({near:.2,n:20,keep:.1,ratio:1.5,sticky:.1,...o});run(process.argv.slice(2),{live,'r1.5':f({}),'r1.4':f({ratio:1.4}),'r1.3':f({ratio:1.3}),'r1.4k05':f({ratio:1.4,keep:.05}),'n16':f({ratio:1.4,n:16})})
