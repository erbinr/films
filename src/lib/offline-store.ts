import { createStore, del, get, set } from 'idb-keyval'
import type { CatalogSnapshot } from '@/lib/types'
import type { PendingStatus } from '@/lib/status-queue'
import type { WatchLog } from '@/lib/watch-log'

// IndexedDB propia de Films: el último catálogo para arrancar sin esperar a la red,
// y la cola de cambios hechos sin conexión.
const store = typeof indexedDB === 'undefined' ? null : createStore('films', 'offline')

const SNAPSHOT_VERSION = 1
const QUEUE_KEY = 'status-queue'
const WATCH_QUEUE_KEY = 'watch-queue'

type SavedSnapshot = { version: number; savedAt: string; snapshot: CatalogSnapshot }

export function snapshotKey(userId: string | null): string {
  return `snapshot:${userId ?? 'anon'}`
}

export async function readSnapshot(userId: string | null): Promise<SavedSnapshot | null> {
  if (!store) return null
  try {
    const saved = await get<SavedSnapshot>(snapshotKey(userId), store)
    if (!saved || saved.version !== SNAPSHOT_VERSION || !Array.isArray(saved.snapshot?.movies)) return null
    return saved
  } catch {
    return null
  }
}

export async function writeSnapshot(userId: string | null, snapshot: CatalogSnapshot): Promise<void> {
  if (!store) return
  try {
    await set(snapshotKey(userId), { version: SNAPSHOT_VERSION, savedAt: new Date().toISOString(), snapshot }, store)
  } catch {
    // Sin espacio o en modo privado: la app sigue funcionando sin caché.
  }
}

export async function clearSnapshot(userId: string | null): Promise<void> {
  if (!store) return
  try {
    await del(snapshotKey(userId), store)
  } catch {
    // nada que hacer
  }
}

export async function readQueue(): Promise<PendingStatus[]> {
  if (!store) return []
  try {
    const queue = await get<PendingStatus[]>(QUEUE_KEY, store)
    return Array.isArray(queue) ? queue : []
  } catch {
    return []
  }
}

export async function writeQueue(queue: PendingStatus[]): Promise<void> {
  if (!store) return
  try {
    if (queue.length === 0) await del(QUEUE_KEY, store)
    else await set(QUEUE_KEY, queue, store)
  } catch {
    // nada que hacer
  }
}

export async function readWatchQueue(): Promise<WatchLog[]> {
  if (!store) return []
  try {
    const queue = await get<WatchLog[]>(WATCH_QUEUE_KEY, store)
    return Array.isArray(queue) ? queue : []
  } catch {
    return []
  }
}

export async function writeWatchQueue(queue: WatchLog[]): Promise<void> {
  if (!store) return
  try {
    if (queue.length === 0) await del(WATCH_QUEUE_KEY, store)
    else await set(WATCH_QUEUE_KEY, queue, store)
  } catch {
    // nada que hacer
  }
}
