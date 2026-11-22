const CACHE = 'films-shell-v2'

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (isApi(url) || isSupabase(url)) {
    event.respondWith(fetch(request))
    return
  }
  if (url.origin !== self.location.origin) return
  event.respondWith(networkFirst(request))
})

function isApi(url) {
  return url.origin === self.location.origin && url.pathname.startsWith('/api/')
}

function isSupabase(url) {
  return url.hostname.endsWith('.supabase.co')
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    if (response.ok && response.type === 'basic') {
      await cache.put(request, response.clone())
    }
    return response
  } catch (error) {
    const cached = await cache.match(request)
    if (cached) return cached
    if (request.mode === 'navigate') {
      const shell = await cache.match('/')
      if (shell) return shell
    }
    throw error
  }
}
