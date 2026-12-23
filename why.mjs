import fs from 'node:fs'
let s = fs.readFileSync('public/sw.js', 'utf8')
s += `
const started = Date.now()
const handled = []
self.addEventListener('fetch', (e) => handled.push([Date.now(), e.request.mode, e.request.destination, e.request.url.slice(-60), e.clientId, e.resultingClientId].join(' ')))
self.addEventListener('message', (e) => e.source.postMessage({ started, handled }))
`
fs.writeFileSync('public/sw.js', s)
