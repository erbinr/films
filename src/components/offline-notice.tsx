import { useSyncExternalStore } from 'react'
import { useCatalog } from '@/catalog/catalog-context'

function subscribe(callback: () => void) {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => {
    window.removeEventListener('online', callback)
    window.removeEventListener('offline', callback)
  }
}

const isOnline = () => navigator.onLine

// Aviso discreto cuando la app enseña lo guardado en el dispositivo o tiene cambios sin enviar.
export function OfflineNotice() {
  const { staleSince, pendingCount, loading } = useCatalog()
  const online = useSyncExternalStore(subscribe, isOnline, () => true)
  const failedRefresh = online && !loading && staleSince != null
  if (online && !failedRefresh && pendingCount === 0) return null
  const parts: string[] = []
  if (!online) parts.push('Sin conexión.')
  else if (failedRefresh) parts.push('No se ha podido actualizar.')
  if (staleSince) parts.push(`Lo que ves es de ${describeAge(staleSince)}.`)
  if (pendingCount > 0) {
    parts.push(
      pendingCount === 1 ? 'Hay 1 cambio por enviar.' : `Hay ${pendingCount} cambios por enviar.`,
    )
  }
  return (
    <p role="status" className="border-b border-border/60 bg-card/80 px-3 py-2 text-sm text-muted-foreground md:px-10">
      {parts.join(' ')}
    </p>
  )
}

function describeAge(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000))
  if (minutes < 2) return 'hace un momento'
  if (minutes < 60) return `hace ${minutes} minutos`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours === 1 ? 'hace una hora' : `hace ${hours} horas`
  const days = Math.round(hours / 24)
  return days === 1 ? 'ayer' : `hace ${days} días`
}
