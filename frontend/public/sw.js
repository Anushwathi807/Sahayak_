// Sahayak offline support. Keeps the app itself, its fonts and icons, and the API answers a
// teacher has already seen (their library, saved items, class marks), so these open without
// internet. Making new content still needs the internet. Registered only in production builds.
const VERSION = 'v2'
const APP_CACHE = `sahayak-app-${VERSION}`
const API_CACHE = 'sahayak-api' // cleared on sign-out (see AuthContext)
const API_ORIGIN = new URL(self.location).searchParams.get('api') || ''
// API answers worth keeping for offline use. Generation (POST) is never cached here.
const API_PATHS = [
  /^\/content(\/|$)/,
  /^\/class-summary$/,
  /^\/students(\/|$)/,
  /^\/quizzes$/,
  /^\/curriculum\/sources$/,
  /^\/daily-nugget$/,
  // Library folders, the material list and each material's text (not the original files: too big)
  /^\/library\/(folders|materials)$/,
  /^\/library\/materials\/[^/]+$/,
]
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(['/', '/favicon.svg', '/manifest.webmanifest'])))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sahayak-app-') && k !== APP_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

async function networkFirst(request, cacheName, fallbackKey) {
  const cache = await caches.open(cacheName)
  try {
    const response = await fetch(request)
    if (response.ok) cache.put(fallbackKey || request, response.clone())
    return response
  } catch {
    const cached = await cache.match(fallbackKey || request, { ignoreVary: true, ignoreSearch: false })
    if (cached) return cached
    throw new Error('offline')
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(APP_CACHE)
  const cached = await cache.match(request)
  const refresh = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') cache.put(request, response.clone())
      return response
    })
    .catch(() => cached)
  return cached || refresh
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  // Pages: try the network, fall back to the app shell so any route opens offline.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, APP_CACHE, '/'))
    return
  }
  // The app's own files (hashed, so a cached copy is always the right one) and Google fonts.
  if ((url.origin === self.location.origin && url.pathname !== '/sw.js') || FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request))
    return
  }
  // The teacher's saved data from the Sahayak API.
  if (API_ORIGIN && url.origin === new URL(API_ORIGIN).origin && API_PATHS.some((re) => re.test(url.pathname))) {
    event.respondWith(networkFirst(request, API_CACHE))
  }
})
