const CACHE = 'sebungkus-v4'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg', '/version.json']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (!url.protocol.startsWith('http')) return
  if (url.origin !== location.origin) return

  // Network-first untuk navigasi & version.json
  if (req.mode === 'navigate' || url.pathname.endsWith('version.json')) {
    e.respondWith(
      fetch(req)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const responseClone = networkResponse.clone()
            caches.open(CACHE).then((c) => c.put(req, responseClone))
          }
          return networkResponse
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('/'))),
    )
    return
  }

  // Aset lain: Cache-first
  e.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseClone = networkResponse.clone()
          caches.open(CACHE).then((c) => c.put(req, responseClone))
        }
        return networkResponse
      })
      return cached || network
    }),
  )
})

self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting()
})
