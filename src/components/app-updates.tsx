import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { APP_VERSION, BUILD_ID } from '@/lib/version'
import {
  decideUpdate,
  isMidInteraction,
  parseVersionInfo,
  reconcileReloadAttempt,
  updateKey,
  writeUpdateFlag,
  UPDATE_RELOAD_KEY,
  type VersionInfo,
} from '@/lib/updates'

const CURRENT: VersionInfo = { version: APP_VERSION, buildId: BUILD_ID }

export function AppUpdates() {
  const [updating, setUpdating] = useState(false)
  const prompted = useRef<string | null>(null)
  const failed = useRef<string | null>(null)
  const applying = useRef(false)

  useEffect(() => {
    failed.current = reconcileReloadAttempt(CURRENT, sessionStorage)
    void check()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check()
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('films:sw-updated', onVisible)
    return () => {
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('films:sw-updated', onVisible)
    }

    async function check() {
      if (applying.current) return
      const remote = await readRemoteVersion()
      await pingServiceWorker()
      const decision = decideUpdate({
        current: CURRENT,
        remote,
        midInteraction: isMidInteraction(),
        failedBuildId: failed.current,
      })
      if (decision === 'none' || !remote) return
      if (decision === 'prompt') {
        prompt(remote)
        return
      }
      apply(remote)
    }

    function prompt(remote: VersionInfo) {
      const key = updateKey(remote)
      if (prompted.current === key) return
      prompted.current = key
      toast('Nueva versión disponible', {
        description: `Films ${remote.version}`,
        duration: Infinity,
        id: 'films-update',
        action: {
          label: 'Actualizar',
          onClick: () => apply(remote),
        },
      })
    }

    function apply(remote: VersionInfo) {
      if (applying.current) return
      applying.current = true
      setUpdating(true)
      writeUpdateFlag(sessionStorage, UPDATE_RELOAD_KEY, updateKey(remote))
      void activateWorkerAndReload()
    }
  }, [])

  if (!updating) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[var(--sala)]/80 px-6 backdrop-blur-sm"
    >
      <p className="font-serif text-2xl text-[var(--cream)]">Actualizando Films…</p>
    </div>
  )
}

async function readRemoteVersion(): Promise<VersionInfo | null> {
  try {
    const response = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!response.ok) return null
    return parseVersionInfo(await response.json())
  } catch {
    return null
  }
}

async function pingServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    await registration?.update()
    if (registration?.waiting) registration.waiting.postMessage('skipWaiting')
  } catch {
    // iOS a veces falla el update silencioso; version.json basta.
  }
}

async function activateWorkerAndReload(): Promise<void> {
  if ('serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      if (registration?.waiting) {
        await new Promise<void>((resolve) => {
          const timeout = window.setTimeout(() => resolve(), 1500)
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => {
              window.clearTimeout(timeout)
              resolve()
            },
            { once: true },
          )
          registration.waiting?.postMessage('skipWaiting')
        })
      }
    } catch {
      // recargamos igual; network-first traerá el HTML nuevo
    }
  }
  window.location.reload()
}
