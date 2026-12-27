/* Krikbuzz Live service worker — installable PWA + safe offline shell.
 *
 * Caching policy:
 *  - App shell (/, index.html, manifest, icons, hashed /assets/*):
 *    cache-first after first successful fetch.
 *  - Navigations: network-first, fall back to cached index.html (SPA).
 *  - /api/* GET: network-only — live score data must never be served stale.
 *    Offline scorecard data is handled at the app layer (explicit cache).
 *  - /api/* mutations and /ws: never intercepted.
 *  - New SW versions wait (no skipWaiting) so users are never mid-session
 *    swapped onto an untested bundle; the page reloads on controllerchange
 *    only when it is safe (handled in main.tsx).
 */

// v3: opening asset renamed to opening.mp4 (was mislabeled .webm) — purge
// older caches so the correctly-typed file is fetched.
const VERSION = 'kb-v3'
const SHELL_CACHE = `${VERSION}-shell`
const ASSET_CACHE = `${VERSION}-assets`
const OFFLINE_URL = '/index.html'

const PRECACHE = ['/', OFFLINE_URL, '/manifest.webmanifest', '/favicon.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => {}),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !k.startsWith(VERSION))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // API reads are live data — never cache. Mutations aren't GET anyway.
  if (url.pathname.startsWith('/api/')) return

  // Hashed build assets are immutable — cache-first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) {
              const clone = res.clone()
              caches.open(ASSET_CACHE).then((c) => c.put(request, clone))
            }
            return res
          }),
      ),
    )
    return
  }

  // Navigations — network-first with SPA/offline fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone()
            caches.open(SHELL_CACHE).then((c) => c.put(OFFLINE_URL, clone))
          }
          return res
        })
        .catch(async () => {
          const cached = await caches.match(OFFLINE_URL)
          return cached || caches.match('/')
        }),
    )
    return
  }

  // Other same-origin GETs (icons, videos, fonts): stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((hit) => {
      const fetched = fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone()
            caches.open(SHELL_CACHE).then((c) => c.put(request, clone))
          }
          return res
        })
        .catch(() => hit)
      return hit || fetched
    }),
  )
})

// Wicket push notifications: show payload, focus/open the app on click.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'Krikbuzz Live', body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Krikbuzz Live', {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag || 'krikbuzz',
      data: { url: data.url || '/live' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url || '/live'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(url)
          return client.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
