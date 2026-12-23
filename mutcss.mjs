import fs from 'node:fs'
const f='public/sw.js'; const s=fs.readFileSync(f,'utf8'); const a='saved(event.request).then((file) =>'
if(s.split(a).length!==2) throw new Error('shape')
fs.writeFileSync(f,s.replace(a,"saved(event.request.url.includes('.css') ? '/none' : event.request).then((file) =>"))
