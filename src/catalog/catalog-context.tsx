import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { clampRating } from '@/lib/rating'
import { toast } from 'sonner'
import { useAuth } from '@/auth/auth-context'
import { usePrefs } from '@/prefs/prefs-context'
import { demoRepository, supabaseRepository, type FilmsRepository } from '@/data/repository'
import { isOnCatalogShelf, pickSuggestionDate, suggestionsForDate, withCinemaSeen } from '@/lib/catalog'
import { todayInLisbon } from '@/lib/format'
import { readQueue, readSnapshot, readWatchQueue, writeQueue, writeSnapshot, writeWatchQueue } from '@/lib/offline-store'
import { availabilityInCountry, isAvailableInCountry, passesHousePrefs } from '@/lib/prefs'
import {
  enqueueStatus,
  isNetworkFailure,
  localStatusRow,
  overlayPending,
  pendingFor,
  type DesiredStatus,
} from '@/lib/status-queue'
import type { DiaryMark } from '@/lib/watch-review'
import { buildWatchLog, enqueueWatch, watchedAtFor, type WatchLog, type WatchPlan } from '@/lib/watch-log'
import type { CatalogSnapshot, FilmList, MovieDetails, Suggestion, UserStatus, WatchStatus } from '@/lib/types'

type CatalogValue = CatalogSnapshot & {
  loading: boolean
  error: string | null
  detail: string | null
  /** Fecha de los datos que se enseñan cuando no se ha podido refrescar (o mientras se refresca al arrancar). */
  staleSince: string | null
  /** Cambios hechos sin conexión que aún no se han enviado. */
  pendingCount: number
  suggestionDate: string | null
  todaySuggestions: Suggestion[]
  /** Se pueden ver en casa en el país elegido (sorteo, mixtape, «los dos la quieren ver»). */
  browseMovies: MovieDetails[]
  /** Lista principal del catálogo: browseMovies más lo que está en cartelera. Sin las ocultas. */
  shelfMovies: MovieDetails[]
  offersFor: (movie: MovieDetails) => MovieDetails['availability']
  movieFor: (movieId: string) => MovieDetails | undefined
  refresh: () => Promise<void>
  statusFor: (movieId: string) => UserStatus | undefined
  setStatus: (movieId: string, status: WatchStatus | null) => Promise<void>
  /**
   * `together`: otros miembros del hogar que la vieron a la vez («la vimos juntos»).
   * `watch`: si la vio de verdad (hoy u otro día, en casa o en el cine), se apunta en el diario del wrapped.
   */
  markWatched: (movieId: string, rating: number, options?: { together?: string[]; watch?: WatchPlan | null }) => Promise<void>
  setRating: (movieId: string, rating: number | null) => Promise<void>
  setWatchedAt: (movieId: string, watchedAt: string) => Promise<void>
  createList: (name: string, description: string | null) => Promise<FilmList | null>
  updateList: (listId: string, name: string, description: string | null) => Promise<void>
  deleteList: (listId: string) => Promise<void>
  toggleListItem: (listId: string, movieId: string) => Promise<void>
  /** Diario del usuario y su hogar: quién tiene apuntada cada película (repaso de vistas del año). */
  loadDiaryMarks: () => Promise<DiaryMark[]>
  /**
   * Apunta en el diario una película que ya estaba vista (repaso del año), sin tocar su estado ni su nota.
   * `together`: miembros del hogar a los que también se les apunta. Falla si no se pudo guardar.
   */
  addToDiary: (movieId: string, plan: WatchPlan, together: string[]) => Promise<void>
}

const CatalogContext = createContext<CatalogValue | null>(null)

const REFRESH_AFTER_MS = 10 * 60 * 1000

const EMPTY_SNAPSHOT: CatalogSnapshot = {
  movies: [],
  suggestions: [],
  statuses: [],
  partnerStatuses: [],
  lists: [],
  items: [],
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth()
  const { country, prefs } = usePrefs()
  const userId = user?.id ?? null
  const demo = user?.demo ?? false
  const repo: FilmsRepository = demo ? demoRepository : supabaseRepository
  const [snapshot, setSnapshot] = useState<CatalogSnapshot>(EMPTY_SNAPSHOT)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const [staleSince, setStaleSince] = useState<string | null>(null)
  const [pendingCount, setPendingCount] = useState(0)
  const lastLoadedAt = useRef(0)
  const hasData = useRef(false)
  const inFlight = useRef<{ key: string; run: Promise<void> } | null>(null)
  const sessionKey = `${userId ?? 'anon'}:${demo ? 'demo' : 'live'}`
  const currentKey = useRef(sessionKey)
  useEffect(() => {
    currentKey.current = sessionKey
  }, [sessionKey])
  const flushing = useRef<Promise<void> | null>(null)

  // Envía lo que se marcó sin conexión. Una intención por película; si algo falla por red, se queda en la cola.
  const flushQueue = useCallback(async () => {
    if (demo || !userId) return
    if (flushing.current) return flushing.current
    const run = (async () => {
      const queue = await readQueue()
      const mine = pendingFor(queue, userId)
      if (mine.length === 0) {
        setPendingCount(await flushWatches(repo, userId))
        return
      }
      let remaining = queue
      for (const op of mine) {
        try {
          if (op.desired == null) await repo.clearStatus(userId, op.movieId)
          else await repo.saveStatus({ userId, movieId: op.movieId, ...op.desired })
          remaining = remaining.filter((item) => item !== op)
        } catch (caught) {
          if (isNetworkFailure(caught)) break
          // Rechazado por el servidor (por ejemplo, la película ya no existe): se descarta.
          remaining = remaining.filter((item) => item !== op)
        }
      }
      await writeQueue(remaining)
      const watches = await flushWatches(repo, userId)
      setPendingCount(pendingFor(remaining, userId).length + watches)
    })()
    flushing.current = run
    try {
      await run
    } finally {
      flushing.current = null
    }
  }, [demo, repo, userId])

  const refresh = useCallback(async () => {
    if (!ready) return
    if (inFlight.current?.key === sessionKey) return inFlight.current.run
    const run = (async () => {
      setLoading(true)
      try {
        await flushQueue()
        const loaded = await repo.load(userId)
        // La sesión cambió mientras se cargaba (entrar, salir, demo): este resultado ya no vale.
        if (currentKey.current !== sessionKey) return
        const queue = demo || !userId ? [] : await readQueue()
        const next = userId ? { ...loaded, statuses: overlayPending(loaded.statuses, queue, userId) } : loaded
        setSnapshot(next)
        hasData.current = next.movies.length > 0
        lastLoadedAt.current = Date.now()
        setError(null)
        setDetail(null)
        setStaleSince(null)
        if (!demo) void writeSnapshot(userId, loaded)
      } catch (caught) {
        if (currentKey.current !== sessionKey) return
        if (hasData.current) {
          // Hay datos guardados: se siguen enseñando y se avisa de que pueden no estar al día.
          setStaleSince((current) => current ?? new Date().toISOString())
          return
        }
        const message = caught instanceof Error ? caught.message : 'No se pudo cargar el catálogo.'
        const extra = caught instanceof Error && 'detail' in caught ? String((caught as { detail?: string }).detail ?? '') : ''
        setError(message)
        setDetail(extra || null)
      } finally {
        setLoading(false)
      }
    })()
    inFlight.current = { key: sessionKey, run }
    try {
      await run
    } finally {
      if (inFlight.current?.run === run) inFlight.current = null
    }
  }, [demo, flushQueue, ready, repo, sessionKey, userId])

  // Arranque: primero lo guardado en el dispositivo (si lo hay), luego la red por detrás.
  useEffect(() => {
    if (!ready) return
    // El proveedor se monta de nuevo al cambiar de cuenta (key en App.tsx), así que aquí no hay datos de otra sesión.
    let active = true
    void (async () => {
      if (!demo) {
        const [saved, queue] = await Promise.all([readSnapshot(userId), userId ? readQueue() : Promise.resolve([])])
        if (!active) return
        if (saved && saved.snapshot.movies.length > 0) {
          const statuses = userId ? overlayPending(saved.snapshot.statuses, queue, userId) : saved.snapshot.statuses
          setSnapshot({ ...saved.snapshot, statuses })
          hasData.current = true
          setStaleSince(saved.savedAt)
          setLoading(false)
        }
        if (userId) setPendingCount(pendingFor(queue, userId).length)
      }
      if (active) await refresh()
    })()
    return () => {
      active = false
    }
  }, [demo, ready, refresh, userId])

  // Volver a la pestaña no descarga todo otra vez: solo si han pasado más de 10 minutos.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastLoadedAt.current < REFRESH_AFTER_MS) return
      void refresh()
    }
    const onOnline = () => {
      void flushQueue().then(() => refresh())
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [flushQueue, refresh])

  const movieById = useMemo(() => new Map(snapshot.movies.map((movie) => [movie.id, movie])), [snapshot.movies])
  const statusByMovie = useMemo(
    () => new Map(snapshot.statuses.map((row) => [row.movie_id, row])),
    [snapshot.statuses],
  )

  const statusFor = useCallback((movieId: string) => statusByMovie.get(movieId), [statusByMovie])

  // Guarda un estado. Sin red, lo deja en la cola y devuelve la fila local para que la interfaz no espere.
  const writeStatus = useCallback(
    async (movieId: string, desired: DesiredStatus | null, current: UserStatus | undefined): Promise<UserStatus | null> => {
      if (!user) return null
      try {
        if (desired == null) {
          await repo.clearStatus(user.id, movieId)
          return null
        }
        return await repo.saveStatus({ userId: user.id, movieId, ...desired })
      } catch (caught) {
        if (user.demo || !isNetworkFailure(caught)) throw caught
        const now = new Date().toISOString()
        const queue = enqueueStatus(await readQueue(), { userId: user.id, movieId, desired, queuedAt: now })
        await writeQueue(queue)
        setPendingCount(pendingFor(queue, user.id).length)
        toast('Sin conexión. Se guardará al volver la red.', { id: 'films-offline-queue' })
        return desired == null ? null : localStatusRow(user.id, movieId, desired, current, now)
      }
    },
    [repo, user],
  )

  const putRow = (movieId: string, row: UserStatus | null) =>
    setSnapshot((state) => ({
      ...state,
      statuses: row
        ? [...state.statuses.filter((item) => item.movie_id !== movieId), row]
        : state.statuses.filter((item) => item.movie_id !== movieId),
    }))

  const restoreStatus = useCallback(
    async (movieId: string, previous: UserStatus | null) => {
      if (!user) return
      try {
        const current = statusByMovie.get(movieId)
        const saved = await writeStatus(
          movieId,
          previous ? { status: previous.status, rating: previous.rating, watchedAt: previous.watched_at } : null,
          current,
        )
        putRow(movieId, saved)
      } catch (caught) {
        toast.error(caught instanceof Error ? caught.message : 'No se pudo deshacer')
      }
    },
    [statusByMovie, user, writeStatus],
  )

  const setStatus = useCallback(
    async (movieId: string, status: WatchStatus | null) => {
      if (!user) return
      const previous = snapshot.statuses
      const current = statusByMovie.get(movieId)
      try {
        if (status == null) {
          putRow(movieId, null)
          await writeStatus(movieId, null, current)
          toast('Quitada de tus listas')
          return
        }
        const watchedAt = status === 'watched' ? (current?.watched_at ?? new Date().toISOString()) : null
        const saved = await writeStatus(movieId, { status, rating: current?.rating ?? null, watchedAt }, current)
        putRow(movieId, saved)
        if (status === 'not_interested') {
          toast('Oculta para ti', {
            action: {
              label: 'Deshacer',
              onClick: () => {
                void restoreStatus(movieId, current ?? null)
              },
            },
          })
        } else {
          toast(status === 'watched' ? 'Marcada como vista' : 'Agregada a Para ver')
        }
      } catch (caught) {
        setSnapshot((state) => ({ ...state, statuses: previous }))
        toast.error(caught instanceof Error ? caught.message : 'No se pudo guardar')
      }
    },
    [restoreStatus, snapshot.statuses, statusByMovie, user, writeStatus],
  )

  // Una visita al cine marca la ficha como «pasó por el cine» en el snapshot local (el trigger lo hace en la base).
  const markCinemaSeen = useCallback((movieId: string, watchedAt: string) => {
    setSnapshot((state) => ({ ...state, movies: withCinemaSeen(state.movies, movieId, watchedAt) }))
  }, [])

  const markTogether = useCallback(
    async (movieId: string, watchedAt: string, memberIds: string[], venue?: 'home' | 'cinema') => {
      try {
        const marked = await repo.markWatchedTogether(movieId, watchedAt, memberIds)
        if (marked.length === 0) return
        if (venue === 'cinema') markCinemaSeen(movieId, watchedAt)
        const now = new Date().toISOString()
        setSnapshot((state) => {
          const others = state.partnerStatuses.filter((row) => !(row.movie_id === movieId && marked.includes(row.user_id)))
          const added = marked.map((userId) => {
            const current = state.partnerStatuses.find((row) => row.movie_id === movieId && row.user_id === userId)
            return {
              id: current?.id ?? `together-${userId}-${movieId}`,
              user_id: userId,
              movie_id: movieId,
              status: 'watched' as const,
              rating: current?.rating ?? null,
              watched_at: current?.status === 'watched' ? current.watched_at : watchedAt,
              created_at: current?.created_at ?? now,
            }
          })
          return { ...state, partnerStatuses: [...others, ...added] }
        })
      } catch {
        toast.error('Tu nota está guardada, pero no se pudo marcar para el resto del hogar.')
      }
    },
    [markCinemaSeen, repo],
  )

  // Apunta el visionado. Sin red se queda en la cola y sale al volver la conexión.
  const logWatch = useCallback(
    async (log: WatchLog) => {
      if (!user || user.demo) return
      try {
        await repo.logWatch(log)
      } catch (caught) {
        if (!isNetworkFailure(caught)) {
          toast.error('Tu nota está guardada, pero no se pudo apuntar el visionado para tu año.')
          return
        }
        const queue = enqueueWatch(await readWatchQueue(), log)
        await writeWatchQueue(queue)
        setPendingCount((count) => count + 1)
        toast('Sin conexión. Se guardará al volver la red.', { id: 'films-offline-queue' })
      }
    },
    [repo, user],
  )

  const markWatched = useCallback(
    async (movieId: string, rating: number, options: { together?: string[]; watch?: WatchPlan | null } = {}) => {
      if (!user) return
      const together = options.together ?? []
      const watch = options.watch ?? null
      const previous = snapshot.statuses
      const current = statusByMovie.get(movieId)
      const score = clampRating(rating)
      const today = todayInLisbon()
      const log = watch ? buildWatchLog({ userId: user.id, movieId, plan: watch, members: together, today }) : null
      // Primera vez que se marca: la fecha de vista es la del visionado. Si ya estaba vista, se conserva la primera.
      const watchedAt = current?.status === 'watched' && current.watched_at
        ? current.watched_at
        : log
          ? watchedAtFor(log.watchedOn, today)
          : (current?.watched_at ?? new Date().toISOString())
      try {
        const saved = await writeStatus(movieId, { status: 'watched', rating: score, watchedAt }, current)
        putRow(movieId, saved)
        toast(`Nota ${score} de 10`)
        if (log) void logWatch(log)
        if (log?.venue === 'cinema') markCinemaSeen(movieId, new Date(`${log.watchedOn}T12:00:00Z`).toISOString())
        if (together.length > 0 && saved && !saved.id.startsWith('pending-')) {
          void markTogether(movieId, saved.watched_at ?? watchedAt, together, watch?.venue)
        }
      } catch (caught) {
        setSnapshot((state) => ({ ...state, statuses: previous }))
        toast.error(caught instanceof Error ? caught.message : 'No se pudo guardar la nota')
      }
    },
    [logWatch, markCinemaSeen, markTogether, snapshot.statuses, statusByMovie, user, writeStatus],
  )

  const patchStatus = useCallback(
    async (movieId: string, patch: Partial<DesiredStatus>, failure: string) => {
      if (!user) return
      const current = statusByMovie.get(movieId)
      if (!current) return
      const previous = snapshot.statuses
      const desired: DesiredStatus = {
        status: current.status,
        rating: 'rating' in patch ? (patch.rating ?? null) : current.rating,
        watchedAt: 'watchedAt' in patch ? (patch.watchedAt ?? null) : current.watched_at,
      }
      putRow(movieId, localStatusRow(user.id, movieId, desired, current, current.created_at))
      try {
        const saved = await writeStatus(movieId, desired, current)
        if (saved) putRow(movieId, saved)
      } catch (caught) {
        setSnapshot((state) => ({ ...state, statuses: previous }))
        toast.error(caught instanceof Error ? caught.message : failure)
      }
    },
    [snapshot.statuses, statusByMovie, user, writeStatus],
  )

  const setRating = useCallback(
    (movieId: string, rating: number | null) => patchStatus(movieId, { rating }, 'No se pudo guardar la nota'),
    [patchStatus],
  )

  const setWatchedAt = useCallback(
    (movieId: string, watchedAt: string) => patchStatus(movieId, { watchedAt }, 'No se pudo guardar la fecha'),
    [patchStatus],
  )

  const createList = useCallback(
    async (name: string, description: string | null) => {
      if (!user) return null
      try {
        const list = await repo.createList(user.id, name, description)
        setSnapshot((state) => ({ ...state, lists: [...state.lists, list] }))
        toast('Lista creada')
        return list
      } catch (caught) {
        toast.error(caught instanceof Error ? caught.message : 'No se pudo crear la lista')
        return null
      }
    },
    [repo, user],
  )

  const updateList = useCallback(
    async (listId: string, name: string, description: string | null) => {
      if (!user) return
      const previous = snapshot.lists
      setSnapshot((state) => ({
        ...state,
        lists: state.lists.map((list) => (list.id === listId ? { ...list, name, description } : list)),
      }))
      try {
        await repo.updateList(user.id, listId, name, description)
      } catch (caught) {
        setSnapshot((state) => ({ ...state, lists: previous }))
        toast.error(caught instanceof Error ? caught.message : 'No se pudo renombrar')
      }
    },
    [repo, snapshot.lists, user],
  )

  const deleteList = useCallback(
    async (listId: string) => {
      if (!user) return
      const previous = snapshot
      setSnapshot((state) => ({
        ...state,
        lists: state.lists.filter((list) => list.id !== listId),
        items: state.items.filter((item) => item.list_id !== listId),
      }))
      try {
        await repo.deleteList(user.id, listId)
        toast('Lista eliminada')
      } catch (caught) {
        setSnapshot(previous)
        toast.error(caught instanceof Error ? caught.message : 'No se pudo eliminar')
      }
    },
    [repo, snapshot, user],
  )

  const toggleListItem = useCallback(
    async (listId: string, movieId: string) => {
      const existing = snapshot.items.find((item) => item.list_id === listId && item.movie_id === movieId)
      if (existing) {
        setSnapshot((state) => ({
          ...state,
          items: state.items.filter((item) => item.id !== existing.id),
        }))
        try {
          await repo.removeItem(listId, movieId)
        } catch (caught) {
          setSnapshot((state) => ({ ...state, items: [...state.items, existing] }))
          toast.error(caught instanceof Error ? caught.message : 'No se pudo quitar')
        }
        return
      }
      const position = snapshot.items.filter((item) => item.list_id === listId).length + 1
      try {
        const item = await repo.addItem(listId, movieId, position)
        setSnapshot((state) => ({ ...state, items: [...state.items, item] }))
        toast('Agregada a la lista')
      } catch (caught) {
        toast.error(caught instanceof Error ? caught.message : 'No se pudo agregar')
      }
    },
    [repo, snapshot.items],
  )

  const suggestionDate = useMemo(
    () =>
      pickSuggestionDate(
        snapshot.suggestions.map((item) => item.date),
        todayInLisbon(),
      ),
    [snapshot.suggestions],
  )
  const todaySuggestions = useMemo(
    () =>
      suggestionsForDate(snapshot.suggestions, suggestionDate).filter((item) => {
        const movie = movieById.get(item.movie_id)
        if (!movie) return false
        return isAvailableInCountry(movie, country) && passesHousePrefs(movie, prefs)
      }),
    [country, movieById, prefs, snapshot.suggestions, suggestionDate],
  )
  const browseMovies = useMemo(
    () =>
      snapshot.movies.filter(
        (movie) => movie.catalog_visible && isAvailableInCountry(movie, country) && passesHousePrefs(movie, prefs),
      ),
    [country, prefs, snapshot.movies],
  )
  const shelfMovies = useMemo(
    () =>
      snapshot.movies.filter(
        (movie) => isOnCatalogShelf(movie, isAvailableInCountry(movie, country)) && passesHousePrefs(movie, prefs),
      ),
    [country, prefs, snapshot.movies],
  )
  const offersFor = useCallback((movie: MovieDetails) => availabilityInCountry(movie, country), [country])
  const movieFor = useCallback((movieId: string) => movieById.get(movieId), [movieById])

  const loadDiaryMarks = useCallback(() => repo.loadDiaryMarks(), [repo])

  const addToDiary = useCallback(
    async (movieId: string, plan: WatchPlan, together: string[]) => {
      if (!user || user.demo) return
      await repo.logWatch(buildWatchLog({ userId: user.id, movieId, plan, members: together, today: todayInLisbon() }))
    },
    [repo, user],
  )

  const value = useMemo<CatalogValue>(
    () => ({
      ...snapshot,
      loading,
      error,
      detail,
      staleSince,
      pendingCount,
      suggestionDate,
      todaySuggestions,
      browseMovies,
      shelfMovies,
      offersFor,
      movieFor,
      refresh,
      statusFor,
      setStatus,
      markWatched,
      setRating,
      setWatchedAt,
      createList,
      updateList,
      deleteList,
      toggleListItem,
      loadDiaryMarks,
      addToDiary,
    }),
    [
      snapshot,
      loading,
      error,
      detail,
      staleSince,
      pendingCount,
      suggestionDate,
      todaySuggestions,
      browseMovies,
      shelfMovies,
      offersFor,
      movieFor,
      refresh,
      statusFor,
      setStatus,
      markWatched,
      setRating,
      setWatchedAt,
      createList,
      updateList,
      deleteList,
      toggleListItem,
      loadDiaryMarks,
      addToDiary,
    ],
  )

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog(): CatalogValue {
  const value = useContext(CatalogContext)
  if (!value) throw new Error('useCatalog fuera de CatalogProvider')
  return value
}

// Envía los visionados apuntados sin conexión. Devuelve cuántos quedan pendientes.
async function flushWatches(repo: FilmsRepository, userId: string): Promise<number> {
  const queue = await readWatchQueue()
  if (queue.length === 0) return 0
  let remaining = queue
  for (const log of queue.filter((item) => item.userId === userId)) {
    try {
      await repo.logWatch(log)
      remaining = remaining.filter((item) => item.id !== log.id)
    } catch (caught) {
      if (isNetworkFailure(caught)) break
      remaining = remaining.filter((item) => item.id !== log.id)
    }
  }
  await writeWatchQueue(remaining)
  return remaining.filter((item) => item.userId === userId).length
}
