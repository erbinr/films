const CACHE = 'films-shell-v3'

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

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') void self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (isApi(url) || isSupabase(url) || isUncachedShell(url)) {
    event.respondWith(fetch(request))
    return
  }
  if (url.origin !== self.location.origin) return
  event.respondWith(networkFirst(request))
})

self.addEventListener('push', (event) => {
  let payload = { title: 'Films', body: '', url: '/', tag: undefined }
  try {
    const parsed = event.data ? event.data.json() : {}
    payload = { ...payload, ...parsed }
  } catch {
    const text = event.data ? event.data.text() : ''
    if (text) payload.body = text
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Films', {
      body: payload.body || '',
      data: { url: payload.url || '/' },
      tag: payload.tag,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = event.notification.data?.url || '/'
  event.waitUntil(openOrFocus(target))
})

function isApi(url) {
  return url.origin === self.location.origin && url.pathname.startsWith('/api/')
}

function isSupabase(url) {
  return url.hostname.endsWith('.supabase.co')
}

function isUncachedShell(url) {
  return url.origin === self.location.origin && (url.pathname === '/version.json' || url.pathname === '/sw.js')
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

async function openOrFocus(path) {
  const url = new URL(path, self.location.origin).href
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const client of windows) {
    if ('focus' in client) {
      await client.focus()
      if ('navigate' in client) await client.navigate(url)
      return
    }
  }
  if (self.clients.openWindow) await self.clients.openWindow(url)
}
