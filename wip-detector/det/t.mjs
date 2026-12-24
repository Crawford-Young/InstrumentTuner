import {read,live,table,print} from './rules.mjs';import * as U from './up.mjs'
const [f,...v]=process.argv.slice(2),t={live};v.forEach((s,i)=>{const [n,o]=s.split('=');t[n+i]=U[n]({clean:.2,base:.003,rel:1,cap:.015,near:.05,...(o?JSON.parse(o):{})})});print(table(read(f.split(',')),t))
