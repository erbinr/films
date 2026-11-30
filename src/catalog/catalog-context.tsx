import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/auth-context'
import { usePrefs } from '@/prefs/prefs-context'
import { demoRepository, supabaseRepository, type FilmsRepository } from '@/data/repository'
import { pickSuggestionDate, suggestionsForDate } from '@/lib/catalog'
import { todayInLisbon } from '@/lib/format'
import { availabilityInCountry, isAvailableInCountry, passesHousePrefs } from '@/lib/prefs'
import type { CatalogSnapshot, FilmList, MovieDetails, Suggestion, UserStatus, WatchStatus } from '@/lib/types'

type CatalogValue = CatalogSnapshot & {
  loading: boolean
  error: string | null
  detail: string | null
  suggestionDate: string | null
  todaySuggestions: Suggestion[]
  browseMovies: MovieDetails[]
  offersFor: (movie: MovieDetails) => MovieDetails['availability']
  refresh: () => Promise<void>
  statusFor: (movieId: string) => UserStatus | undefined
  setStatus: (movieId: string, status: WatchStatus | null) => Promise<void>
  markWatched: (movieId: string, rating: number) => Promise<void>
  setRating: (movieId: string, rating: number | null) => Promise<void>
  setWatchedAt: (movieId: string, watchedAt: string) => Promise<void>
  createList: (name: string, description: string | null) => Promise<FilmList | null>
  updateList: (listId: string, name: string, description: string | null) => Promise<void>
  deleteList: (listId: string) => Promise<void>
  toggleListItem: (listId: string, movieId: string) => Promise<void>
}

const CatalogContext = createContext<CatalogValue | null>(null)

export function CatalogProvider({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth()
  const { country, prefs } = usePrefs()
  const repo: FilmsRepository = user?.demo ? demoRepository : supabaseRepository
  const [snapshot, setSnapshot] = useState<CatalogSnapshot>({
    movies: [],
    suggestions: [],
    statuses: [],
    partnerStatuses: [],
    lists: [],
    items: [],
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!ready) return
    setLoading(true)
    try {
      const next = await repo.load(user?.id ?? null)
      setSnapshot(next)
      setError(null)
      setDetail(null)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'No se pudo cargar el catálogo.'
      const extra = caught instanceof Error && 'detail' in caught ? String((caught as { detail?: string }).detail ?? '') : ''
      setError(message)
      setDetail(extra || null)
    } finally {
      setLoading(false)
    }
  }, [ready, repo, user])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const onFocus = () => {
      void refresh()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  const statusFor = useCallback(
    (movieId: string) => snapshot.statuses.find((row) => row.movie_id === movieId),
    [snapshot.statuses],
  )

  const setStatus = useCallback(
    async (movieId: string, status: WatchStatus | null) => {
      if (!user) return
      const previous = snapshot.statuses
      const current = previous.find((row) => row.movie_id === movieId)
      try {
        if (status == null) {
          setSnapshot((state) => ({ ...state, statuses: state.statuses.filter((row) => row.movie_id !== movieId) }))
          await repo.clearStatus(user.id, movieId)
          toast('Quitada de tus listas')
          return
        }
        const watchedAt = status === 'watched' ? (current?.watched_at ?? new Date().toISOString()) : null
        const saved = await repo.saveStatus({
          userId: user.id,
          movieId,
          status,
          rating: current?.rating ?? null,
          watchedAt,
        })
        setSnapshot((state) => ({
          ...state,
          statuses: [...state.statuses.filter((row) => row.movie_id !== movieId), saved],
        }))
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
          toast(status === 'watched' ? 'Marcada como vista' : 'Añadida a Para ver')
        }
      } catch (caught) {
        setSnapshot((state) => ({ ...state, statuses: previous }))
        toast.error(caught instanceof Error ? caught.message : 'No se pudo guardar')
      }
    },
    [repo, snapshot.statuses, user],
  )

  const restoreStatus = useCallback(
    async (movieId: string, previous: UserStatus | null) => {
      if (!user) return
      if (!previous) {
        await repo.clearStatus(user.id, movieId)
        setSnapshot((state) => ({ ...state, statuses: state.statuses.filter((row) => row.movie_id !== movieId) }))
        return
      }
      const saved = await repo.saveStatus({
        userId: user.id,
        movieId,
        status: previous.status,
        rating: previous.rating,
        watchedAt: previous.watched_at,
      })
      setSnapshot((state) => ({
        ...state,
        statuses: [...state.statuses.filter((row) => row.movie_id !== movieId), saved],
      }))
    },
    [repo, user],
  )

  const markWatched = useCallback(
    async (movieId: string, rating: number) => {
      if (!user) return
      const previous = snapshot.statuses
      const current = previous.find((row) => row.movie_id === movieId)
      const score = Math.min(10, Math.max(1, Math.round(rating)))
      try {
        const saved = await repo.saveStatus({
          userId: user.id,
          movieId,
          status: 'watched',
          rating: score,
          watchedAt: current?.watched_at ?? new Date().toISOString(),
        })
        setSnapshot((state) => ({
          ...state,
          statuses: [...state.statuses.filter((row) => row.movie_id !== movieId), saved],
        }))
        toast(`Nota ${score} de 10`)
      } catch (caught) {
        setSnapshot((state) => ({ ...state, statuses: previous }))
        toast.error(caught instanceof Error ? caught.message : 'No se pudo guardar la nota')
      }
    },
    [repo, snapshot.statuses, user],
  )

  const setRating = useCallback(
    async (movieId: string, rating: number | null) => {
      if (!user) return
      const previous = snapshot.statuses
      setSnapshot((state) => ({
        ...state,
        statuses: state.statuses.map((row) => (row.movie_id === movieId ? { ...row, rating } : row)),
      }))
      try {
        await repo.setRating(user.id, movieId, rating)
      } catch (caught) {
        setSnapshot((state) => ({ ...state, statuses: previous }))
        toast.error(caught instanceof Error ? caught.message : 'No se pudo guardar la nota')
      }
    },
    [repo, snapshot.statuses, user],
  )

  const setWatchedAt = useCallback(
    async (movieId: string, watchedAt: string) => {
      if (!user) return
      const previous = snapshot.statuses
      setSnapshot((state) => ({
        ...state,
        statuses: state.statuses.map((row) => (row.movie_id === movieId ? { ...row, watched_at: watchedAt } : row)),
      }))
      try {
        await repo.setWatchedAt(user.id, movieId, watchedAt)
      } catch (caught) {
        setSnapshot((state) => ({ ...state, statuses: previous }))
        toast.error(caught instanceof Error ? caught.message : 'No se pudo guardar la fecha')
      }
    },
    [repo, snapshot.statuses, user],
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
        toast('Añadida a la lista')
      } catch (caught) {
        toast.error(caught instanceof Error ? caught.message : 'No se pudo añadir')
      }
    },
    [repo, snapshot.items],
  )

  const suggestionDate = pickSuggestionDate(
    snapshot.suggestions.map((item) => item.date),
    todayInLisbon(),
  )
  const todaySuggestions = suggestionsForDate(snapshot.suggestions, suggestionDate).filter((item) => {
    const movie = snapshot.movies.find((entry) => entry.id === item.movie_id)
    if (!movie) return false
    return isAvailableInCountry(movie, country) && passesHousePrefs(movie, prefs)
  })
  const browseMovies = snapshot.movies.filter((movie) => isAvailableInCountry(movie, country) && passesHousePrefs(movie, prefs))
  const offersFor = (movie: MovieDetails) => availabilityInCountry(movie, country)

  const value = useMemo<CatalogValue>(
    () => ({
      ...snapshot,
      loading,
      error,
      detail,
      suggestionDate,
      todaySuggestions,
      browseMovies,
      offersFor,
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
    }),
    [
      snapshot,
      loading,
      error,
      detail,
      suggestionDate,
      todaySuggestions,
      browseMovies,
      offersFor,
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
    ],
  )

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog(): CatalogValue {
  const value = useContext(CatalogContext)
  if (!value) throw new Error('useCatalog fuera de CatalogProvider')
  return value
}
