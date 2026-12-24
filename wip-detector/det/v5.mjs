import {run,mk,live} from './mem.mjs'
const f=(o)=>mk({near:.2,n:20,keep:.1,ratio:1.5,...o});run(process.argv.slice(2),{live,'base':f({}),'st.1':f({sticky:.1}),'st.05':f({sticky:.05}),'r1.2st':f({ratio:1.2,sticky:.1}),'n12st':f({n:12,sticky:.1}),'near.3st':f({near:.3,sticky:.1}),'near.3n12':f({near:.3,n:12,sticky:.1})})
