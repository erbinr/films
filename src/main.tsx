import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fraunces/wght.css'
import '@fontsource-variable/outfit/wght.css'
import './index.css'
import App from './App.tsx'
import { dressFavicon } from '@/lib/favicon'

dressFavicon()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Tras un despliegue, una pestaña abierta puede pedir un chunk que ya no existe. Se recarga una vez
// para coger el index.html nuevo; si vuelve a fallar enseguida, no se insiste.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'films.preload-reload'
  const last = Number(sessionStorage.getItem(key) ?? 0)
  if (Date.now() - last < 60_000) return
  sessionStorage.setItem(key, String(Date.now()))
  event.preventDefault()
  window.location.reload()
})

// Pide que el navegador no borre la caché y los datos guardados cuando ande justo de espacio.
if (import.meta.env.PROD && navigator.storage?.persist) {
  void navigator.storage.persisted().then((already) => (already ? true : navigator.storage.persist())).catch(() => false)
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true
      return
    }
    window.dispatchEvent(new Event('films:sw-updated'))
  })
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').then((registration) => registration.update())
  })
}
