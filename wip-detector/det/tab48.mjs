import {read,live,table} from './rules.mjs';import {repo} from './up.mjs'
const R=n=>table(read([0,1,2].map(i=>`c/${n}-${i}.v8`)),{live,repo:repo()}),A=R('held44'),B=R('held48');const p=q=>(100*q.bad/q.n).toFixed(1)
console.log('| group | live 44.1 | live 48 | new 48 |\n|---|---|---|---|');for(const g in A)console.log(`| ${g} | ${p(A[g].live)} | ${p(B[g].live)} | ${p(B[g].repo)}${+p(B[g].repo)>+p(B[g].live)?' WORSE than live 48':''}${+p(B[g].repo)>+p(A[g].live)?' WORSE than live 44.1':''} |`)
