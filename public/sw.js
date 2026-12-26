// SteppingStones service worker. Plain JS on purpose: no build step, easy to read.
const VERSION = 'v2' // v1 could hold a page saved under a script's name, so its caches are dropped
const SHELL = `ss-shell-${VERSION}`
const ASSETS = `ss-assets-${VERSION}`

const isPage = (res) => (res.headers.get('content-type') || '').includes('text/html')

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon.svg'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, ASSETS].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // Supabase and Google go straight to the network

  // Hashed build files never change, so the cache wins.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.open(ASSETS).then(async (c) => {
        const hit = await c.match(req)
        if (hit && !isPage(hit)) return hit
        let res = await fetch(req)
        // The host answers a missing file with the app's page. Never keep that as a script: ask again past the
        // browser's own cache, and report it missing if it still is.
        if (isPage(res)) res = await fetch(req.url, { cache: 'reload' })
        if (isPage(res)) return new Response('', { status: 404 })
        if (res.ok) c.put(req, res.clone())
        return res
      }),
    )
    return
  }

  // Pages: the network first so updates arrive, the saved copy when there is no signal.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(SHELL).then((c) => c.put('/', res.clone()))
          return res
        })
        .catch(() => caches.match('/').then((r) => r ?? Response.error())),
    )
    return
  }

  e.respondWith(caches.match(req).then((hit) => hit ?? fetch(req)))
})

/** Asks the open app to play its sound. False if it is closed, hidden, muted or slow to answer. */
async function playedInApp(kind) {
  try {
    const open = (await self.clients.matchAll({ type: 'window' })).find((c) => c.visibilityState === 'visible')
    if (!open) return false
    return await new Promise((done) => {
      const ch = new MessageChannel()
      ch.port1.onmessage = (e) => done(e.data === true)
      setTimeout(() => done(false), 400)
      open.postMessage({ type: 'push', kind }, [ch.port2])
    })
  } catch { return false }
}

self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: 'SteppingStones', body: e.data ? e.data.text() : '' } }
  e.waitUntil(
    // only the app itself can play our sounds, so if it is open and did, the notification stays quiet
    playedInApp(d.kind === 'nudge' ? 'nudge' : 'reminder').then((played) => self.registration.showNotification(d.title || 'SteppingStones', {
      body: d.body || '',
      tag: d.tag,
      silent: played,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge.png',
      data: { url: d.url || '/?log=1' },
    })),
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || '/?log=1'
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) { c.postMessage({ type: 'open-log' }); return c.focus() }
      }
      return self.clients.openWindow(url)
    }),
  )
})
