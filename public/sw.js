// Films service worker. En el build, vite.config.ts sustituye BUILD_ID y PRECACHE (ver films-sw-precache).
// En desarrollo no se registra.
const BUILD_ID = 'dev'
const PRECACHE = []

const SHELL_CACHE = `films-shell-${BUILD_ID}`
const ASSET_CACHE = 'films-assets-v1'
// Los pósters de TMDB no pasan por aquí: llegan sin CORS (respuesta opaca, que cuenta como varios MB de cuota
// cada una) y TMDB ya los sirve con max-age de un año, así que la caché HTTP del navegador los guarda.
const KNOWN_CACHES = [SHELL_CACHE, ASSET_CACHE]
const ASSET_LIMIT = 120

self.addEventListener('install', (event) => {
  event.waitUntil(
    precache()
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !KNOWN_CACHES.includes(key)).map((key) => caches.delete(key))))
      .then(() => trim(ASSET_CACHE, ASSET_LIMIT))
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
  if (url.origin !== self.location.origin) return
  if (isApi(url) || isUncachedShell(url)) return
  if (request.mode === 'navigate') {
    event.respondWith(navigation(request))
    return
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(assetFirst(request))
    return
  }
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
  return url.pathname.startsWith('/api/')
}

function isUncachedShell(url) {
  return url.pathname === '/version.json' || url.pathname === '/sw.js'
}

// Todo lo que el build sabe que hace falta para abrir la app sin red: index.html y los ficheros con hash.
async function precache() {
  if (PRECACHE.length === 0) return
  const shell = await caches.open(SHELL_CACHE)
  const assets = await caches.open(ASSET_CACHE)
  await Promise.all(
    PRECACHE.map(async (path) => {
      const target = path.startsWith('/assets/') ? assets : shell
      if (await target.match(path, { ignoreVary: true })) return
      const response = await fetch(path, { cache: 'no-cache' })
      if (response.ok) await target.put(path, response)
    }),
  )
}

// Navegación: la red primero (para recibir despliegues), y sin red el index.html guardado.
async function navigation(request) {
  const cache = await caches.open(SHELL_CACHE)
  try {
    const response = await fetch(request)
    if (response.ok && response.type === 'basic') await cache.put('/', response.clone())
    return response
  } catch (error) {
    const shell = (await cache.match('/', { ignoreVary: true })) || (await cache.match('/index.html', { ignoreVary: true }))
    if (shell) return shell
    throw error
  }
}

// Los ficheros de /assets/ llevan hash en el nombre: si están guardados no cambian nunca.
async function assetFirst(request) {
  const cache = await caches.open(ASSET_CACHE)
  // ignoreVary: los módulos se piden con cabecera Origin y el precache sin ella; con `Vary: Origin` no casarían.
  const cached = await cache.match(request, { ignoreVary: true, ignoreSearch: true })
  if (cached) return cached
  const response = await fetch(request)
  const type = response.headers.get('content-type') || ''
  // Un chunk que ya no existe responde con el index.html (fallback de SPA). No se guarda.
  if (response.ok && response.type === 'basic' && !type.includes('text/html')) {
    await cache.put(request, response.clone())
  }
  return response
}

async function networkFirst(request) {
  const cache = await caches.open(SHELL_CACHE)
  try {
    const response = await fetch(request)
    if (response.ok && response.type === 'basic') await cache.put(request, response.clone())
    return response
  } catch (error) {
    const cached = await cache.match(request, { ignoreVary: true })
    if (cached) return cached
    throw error
  }
}

// Borra las entradas más antiguas (el orden de keys() es el de inserción).
async function trim(name, limit) {
  const cache = await caches.open(name)
  const keys = await cache.keys()
  if (keys.length <= limit) return
  await Promise.all(keys.slice(0, keys.length - limit).map((key) => cache.delete(key)))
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
