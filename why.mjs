import fs from 'node:fs'
let s = fs.readFileSync('public/sw.js', 'utf8')
const swap = (a, b) => { if (s.split(a).length !== 2) throw new Error(a); s = s.replace(a, b) }
swap("saved(event.request).then((file) => file ?? fetchWithin(event.request, FILE_LIMIT_MS))",
`caches.match(event.request, { cacheName: CACHE }).then((f) => f ?? why('nomatch', event), (e) => why('threw-' + e, event))`)
s += `
async function why(reason, event) {
  const names = await caches.keys().catch((e) => ['keys-' + e])
  const again = await caches.match(event.request, { cacheName: CACHE }).then((f) => (f ? 'found' : 'none'), (e) => 'threw-' + e)
  const url = event.request.url + '&why=' + encodeURIComponent([reason, names, 'again', again].join('|'))
  return event.request.mode === 'no-cors' ? fetch(url, { mode: 'no-cors' }) : fetch(url)
}
`
fs.writeFileSync('public/sw.js', s)
