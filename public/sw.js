const CACHE_VERSION = 'v2'
const CACHE_PREFIX = 'macro-tracker-'
const SHELL_CACHE = `${CACHE_PREFIX}shell-${CACHE_VERSION}`
const ASSET_CACHE = `${CACHE_PREFIX}assets-${CACHE_VERSION}`
const SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(async (cache) => {
        await cache.addAll(SHELL_URLS)
        const index = await cache.match('/index.html')
        if (!index) throw new Error('The app shell could not be cached.')

        const html = await index.text()
        const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)]
          .map((match) => match[1])
        if (assets.length === 0) throw new Error('The production app assets could not be found.')
        await cache.addAll(assets)
      })
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== SHELL_CACHE && key !== ASSET_CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)

  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .catch(async () => (await caches.match(request)) || (await caches.match('/index.html'))),
    )
    return
  }

  if (!['script', 'style', 'font', 'image'].includes(request.destination)) return

  event.respondWith(
    caches.open(ASSET_CACHE).then(async (cache) => {
      const cached = await caches.match(request)
      if (cached) return cached

      return fetch(request).then(async (response) => {
        if (response.ok) {
          try {
            await cache.put(request, response.clone())
          } catch (error) {
            console.error('Could not cache an app asset; the network response is still available.', error)
          }
        }
        return response
      })
    }),
  )
})
