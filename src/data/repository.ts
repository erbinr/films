import { demoCatalog } from '@/data/demo'
import { asRating } from '@/lib/rating'
import { asMainCast } from '@/lib/cast'
import { asNumber, todayInLisbon } from '@/lib/format'
import { fetchAllPages } from '@/lib/paging'
import { supabase } from '@/lib/supabase'
import type { WatchLog } from '@/lib/watch-log'
import type { DiaryMark } from '@/lib/watch-review'
import type {
  Availability,
  AvailabilityType,
  CatalogSnapshot,
  FilmList,
  ListItem,
  Movie,
  MovieDetails,
  Suggestion,
  UserStatus,
  WatchStatus,
} from '@/lib/types'

export class DataError extends Error {
  readonly detail?: string
  constructor(message: string, detail?: string) {
    super(message)
    this.detail = detail
  }
}

export type FilmsRepository = {
  load(userId: string | null): Promise<CatalogSnapshot>
  saveStatus(input: {
    userId: string
    movieId: string
    status: WatchStatus
    rating: number | null
    watchedAt: string | null
  }): Promise<UserStatus>
  clearStatus(userId: string, movieId: string): Promise<void>
  setRating(userId: string, movieId: string, rating: number | null): Promise<void>
  setWatchedAt(userId: string, movieId: string, watchedAt: string): Promise<void>
  createList(userId: string, name: string, description: string | null): Promise<FilmList>
  updateList(userId: string, listId: string, name: string, description: string | null): Promise<void>
  deleteList(userId: string, listId: string): Promise<void>
  addItem(listId: string, movieId: string, position: number): Promise<ListItem>
  removeItem(listId: string, movieId: string): Promise<void>
  /** «La vimos juntos»: marca la película como vista para esos miembros del hogar. Devuelve a quién se marcó. */
  markWatchedTogether(movieId: string, watchedAt: string, memberIds: string[]): Promise<string[]>
  /** Apunta un visionado en el diario (y a los acompañantes del hogar). Reenviarlo con el mismo id no lo duplica. */
  logWatch(log: WatchLog): Promise<void>
  /** Quién tiene apuntada cada película en el diario (el usuario y su hogar, lo que deje ver la RLS). */
  loadDiaryMarks(): Promise<DiaryMark[]>
}

// Columnas que pinta el cliente. `watch_providers` (caché de TMDB para todas las regiones) se queda fuera:
// la usa solo el Worker y era más del 80 % del peso de la respuesta.
export const MOVIE_COLUMNS = [
  'id',
  'tmdb_id',
  'imdb_id',
  'title',
  'original_title',
  'original_language',
  'title_es',
  'title_pt',
  'title_en',
  'year',
  'country_code',
  'genres',
  'runtime',
  'overview',
  'poster_url',
  'backdrop_url',
  'trailer_url',
  'imdb_rating',
  'rt_score',
  'metascore',
  'tmdb_vote_average',
  'director',
  'main_cast',
  'created_at',
  'catalog_visible',
  'catalog_source',
  'in_cinema',
  'cinema_left_at',
] as const

const AVAILABILITY_COLUMNS = 'id, movie_id, provider, type, price_eur, url, country, checked_at'
const MOVIE_SELECT = `${MOVIE_COLUMNS.join(', ')}, films_availability(${AVAILABILITY_COLUMNS})`
const SUGGESTION_COLUMNS = 'date, movie_id, position, reason'
// La portada solo necesita la fecha de hoy (o la última anterior). Con 30 días sobra margen.
export const SUGGESTION_WINDOW_DAYS = 30
const SUGGESTION_FALLBACK_ROWS = 12

export function suggestionsSince(today: string, days = SUGGESTION_WINDOW_DAYS): string {
  const date = new Date(`${today}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

const DEMO_KEY = 'films.demo.v1'
const DEMO_USER = '00000000-0000-4000-8000-00000000d3b0'

type DemoState = {
  statuses: UserStatus[]
  lists: FilmList[]
  items: ListItem[]
}

export const supabaseRepository: FilmsRepository = {
  async load(userId) {
    const [moviesResult, suggestionsResult] = await Promise.all([
      // En bloques de 1.000: PostgREST recorta cada respuesta a 1.000 filas sin avisar.
      fetchAllPages((from, to) =>
        supabase
          .from('films_movies')
          .select(MOVIE_SELECT)
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, to),
      ),
      supabase
        .from('films_daily_suggestions')
        .select(SUGGESTION_COLUMNS)
        .gte('date', suggestionsSince(todayInLisbon())),
    ])
    const catalogError = moviesResult.error ?? suggestionsResult.error
    if (catalogError) throw explain(catalogError)
    const movies = ((moviesResult.data ?? []) as unknown as MovieRow[]).map(mapMovie)
    let suggestions = (suggestionsResult.data ?? []) as Suggestion[]
    if (suggestions.length === 0) {
      // Si no hay nada reciente, la portada enseña la última fecha que exista.
      const latest = await supabase
        .from('films_daily_suggestions')
        .select(SUGGESTION_COLUMNS)
        .order('date', { ascending: false })
        .limit(SUGGESTION_FALLBACK_ROWS)
      if (latest.error) throw explain(latest.error)
      suggestions = (latest.data ?? []) as Suggestion[]
    }
    if (!userId) {
      return { movies, suggestions, statuses: [], partnerStatuses: [], lists: [], items: [] }
    }
    const [statusResult, listsResult] = await Promise.all([
      supabase.from('films_user_status').select('*'),
      supabase.from('films_lists').select('*').eq('user_id', userId).order('created_at'),
    ])
    const failure = moviesResult.error ?? suggestionsResult.error ?? statusResult.error ?? listsResult.error
    if (failure) throw explain(failure)
    const lists = (listsResult.data ?? []).map(mapList)
    let items: ListItem[] = []
    if (lists.length > 0) {
      const itemsResult = await supabase
        .from('films_list_items')
        .select('*')
        .in(
          'list_id',
          lists.map((list) => list.id),
        )
      if (itemsResult.error) throw explain(itemsResult.error)
      items = (itemsResult.data ?? []).map(mapItem)
    }
    const allStatuses = (statusResult.data ?? []).map(mapStatus)
    return {
      movies,
      suggestions,
      statuses: allStatuses.filter((row) => row.user_id === userId),
      partnerStatuses: allStatuses.filter((row) => row.user_id !== userId),
      lists,
      items,
    }
  },
  async saveStatus(input) {
    const { data, error } = await supabase
      .from('films_user_status')
      .upsert(
        {
          user_id: input.userId,
          movie_id: input.movieId,
          status: input.status,
          rating: input.rating,
          watched_at: input.watchedAt,
        },
        { onConflict: 'user_id,movie_id' },
      )
      .select('*')
      .single()
    if (error) throw explain(error)
    return mapStatus(data)
  },
  async clearStatus(userId, movieId) {
    const { error } = await supabase.from('films_user_status').delete().eq('user_id', userId).eq('movie_id', movieId)
    if (error) throw explain(error)
  },
  async setRating(userId, movieId, rating) {
    const { error } = await supabase
      .from('films_user_status')
      .update({ rating })
      .eq('user_id', userId)
      .eq('movie_id', movieId)
    if (error) throw explain(error)
  },
  async setWatchedAt(userId, movieId, watchedAt) {
    const { error } = await supabase
      .from('films_user_status')
      .update({ watched_at: watchedAt })
      .eq('user_id', userId)
      .eq('movie_id', movieId)
    if (error) throw explain(error)
  },
  async createList(userId, name, description) {
    const { data, error } = await supabase
      .from('films_lists')
      .insert({ user_id: userId, name, description })
      .select('*')
      .single()
    if (error) throw explain(error)
    return mapList(data)
  },
  async updateList(userId, listId, name, description) {
    const { error } = await supabase
      .from('films_lists')
      .update({ name, description })
      .eq('id', listId)
      .eq('user_id', userId)
    if (error) throw explain(error)
  },
  async deleteList(userId, listId) {
    const { error } = await supabase.from('films_lists').delete().eq('id', listId).eq('user_id', userId)
    if (error) throw explain(error)
  },
  async addItem(listId, movieId, position) {
    const { data, error } = await supabase
      .from('films_list_items')
      .insert({ list_id: listId, movie_id: movieId, position })
      .select('*')
      .single()
    if (error) throw explain(error)
    return mapItem(data)
  },
  async removeItem(listId, movieId) {
    const { error } = await supabase.from('films_list_items').delete().eq('list_id', listId).eq('movie_id', movieId)
    if (error) throw explain(error)
  },
  async markWatchedTogether(movieId, watchedAt, memberIds) {
    if (memberIds.length === 0) return []
    const { data, error } = await supabase.rpc('films_mark_watched_together', {
      p_movie: movieId,
      p_watched_at: watchedAt,
      p_members: memberIds,
    })
    if (error) throw explain(error)
    return ((data ?? []) as unknown[]).map((row) => (typeof row === 'string' ? row : String((row as Record<string, unknown>).films_mark_watched_together ?? '')))
  },
  async logWatch(log) {
    const { error } = await supabase.from('films_watch_events').upsert(
      {
        id: log.id,
        user_id: log.userId,
        movie_id: log.movieId,
        watched_on: log.watchedOn,
        venue: log.venue,
        cinema_name: log.cinemaName,
        session_id: log.sessionId,
      },
      { onConflict: 'id', ignoreDuplicates: true },
    )
    if (error) throw explain(error)
    if (log.members.length === 0 || !log.sessionId) return
    const { error: together } = await supabase.rpc('films_log_watch_together', {
      p_movie: log.movieId,
      p_watched_on: log.watchedOn,
      p_venue: log.venue,
      p_cinema_name: log.cinemaName,
      p_session: log.sessionId,
      p_members: log.members,
    })
    if (together) throw explain(together)
  },
  async loadDiaryMarks() {
    const { data, error } = await fetchAllPages((from, to) =>
      supabase.from('films_watch_events').select('id, user_id, movie_id').order('id').range(from, to),
    )
    if (error) throw explain(error)
    return ((data ?? []) as { user_id: string; movie_id: string }[]).map((row) => ({ userId: row.user_id, movieId: row.movie_id }))
  },
}

export const demoRepository: FilmsRepository = {
  async load() {
    const catalog = demoCatalog()
    const state = readDemo()
    return { ...catalog, partnerStatuses: [], ...state }
  },
  async saveStatus(input) {
    const state = readDemo()
    const now = new Date().toISOString()
    const current = state.statuses.find((row) => row.movie_id === input.movieId)
    const next: UserStatus = {
      id: current?.id ?? crypto.randomUUID(),
      user_id: DEMO_USER,
      movie_id: input.movieId,
      status: input.status,
      rating: input.rating,
      watched_at: input.watchedAt,
      created_at: current?.created_at ?? now,
    }
    state.statuses = [...state.statuses.filter((row) => row.movie_id !== input.movieId), next]
    writeDemo(state)
    return next
  },
  async clearStatus(_userId, movieId) {
    const state = readDemo()
    state.statuses = state.statuses.filter((row) => row.movie_id !== movieId)
    writeDemo(state)
  },
  async setRating(_userId, movieId, rating) {
    const state = readDemo()
    state.statuses = state.statuses.map((row) => (row.movie_id === movieId ? { ...row, rating } : row))
    writeDemo(state)
  },
  async setWatchedAt(_userId, movieId, watchedAt) {
    const state = readDemo()
    state.statuses = state.statuses.map((row) => (row.movie_id === movieId ? { ...row, watched_at: watchedAt } : row))
    writeDemo(state)
  },
  async createList(_userId, name, description) {
    const state = readDemo()
    const list: FilmList = {
      id: crypto.randomUUID(),
      user_id: DEMO_USER,
      name,
      description,
      created_at: new Date().toISOString(),
    }
    state.lists = [...state.lists, list]
    writeDemo(state)
    return list
  },
  async updateList(_userId, listId, name, description) {
    const state = readDemo()
    state.lists = state.lists.map((list) => (list.id === listId ? { ...list, name, description } : list))
    writeDemo(state)
  },
  async deleteList(_userId, listId) {
    const state = readDemo()
    state.lists = state.lists.filter((list) => list.id !== listId)
    state.items = state.items.filter((item) => item.list_id !== listId)
    writeDemo(state)
  },
  async addItem(listId, movieId, position) {
    const state = readDemo()
    const item: ListItem = {
      id: crypto.randomUUID(),
      list_id: listId,
      movie_id: movieId,
      position,
      created_at: new Date().toISOString(),
    }
    state.items = [...state.items, item]
    writeDemo(state)
    return item
  },
  async markWatchedTogether() {
    return []
  },
  async logWatch() {
    // El modo demo no tiene diario.
  },
  async loadDiaryMarks() {
    return []
  },
  async removeItem(listId, movieId) {
    const state = readDemo()
    state.items = state.items.filter((item) => !(item.list_id === listId && item.movie_id === movieId))
    writeDemo(state)
  },
}

function explain(error: { message: string; code?: string }): DataError {
  const missing =
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /films_|schema cache|does not exist/i.test(error.message)
  if (missing) {
    return new DataError(
      'El catálogo todavía no está en la base de datos. Aplica supabase/migrations/0001_films.sql y luego la ingestión.',
      error.message,
    )
  }
  return new DataError('No se ha podido completar. Prueba de nuevo en un momento.', error.message)
}

type MovieRow = Movie & { films_availability?: AvailabilityRow[] }
type AvailabilityRow = Omit<Availability, 'type' | 'price_eur'> & { type: string; price_eur: unknown }

function mapMovie(row: MovieRow): MovieDetails {
  const availability = (row.films_availability ?? []).map((item) => ({
    ...item,
    type: item.type as AvailabilityType,
    price_eur: asNumber(item.price_eur),
  }))
  const { films_availability: _ignored, ...movie } = row
  return {
    ...movie,
    imdb_rating: asNumber(movie.imdb_rating),
    tmdb_vote_average: asNumber(movie.tmdb_vote_average),
    rt_score: movie.rt_score == null ? null : Number(movie.rt_score),
    metascore: asNumber(movie.metascore),
    country_code: typeof movie.country_code === 'string' && /^[A-Z]{2}$/.test(movie.country_code) ? movie.country_code : null,
    genres: movie.genres ?? [],
    main_cast: asMainCast(movie.main_cast),
    created_at: typeof movie.created_at === 'string' ? movie.created_at : null,
    catalog_visible: movie.catalog_visible !== false,
    catalog_source: movie.catalog_source === 'cinema' ? 'cinema' : 'catalog',
    in_cinema: movie.in_cinema === true,
    cinema_left_at: typeof movie.cinema_left_at === 'string' ? movie.cinema_left_at : null,
    availability,
  }
}

// La nota llega como numeric: PostgREST puede devolverla como texto. Se normaliza a número en medios puntos.
function mapStatus(row: UserStatus): UserStatus {
  return { ...row, rating: asRating(row.rating) }
}

function mapList(row: FilmList): FilmList {
  return row
}

function mapItem(row: ListItem): ListItem {
  return row
}

function readDemo(): DemoState {
  const raw = localStorage.getItem(DEMO_KEY)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DemoState
      if (Array.isArray(parsed.statuses) && Array.isArray(parsed.lists) && Array.isArray(parsed.items)) return parsed
    } catch {
      // vuelve al ejemplo inicial
    }
  }
  const initial = initialDemo()
  writeDemo(initial)
  return initial
}

function writeDemo(state: DemoState) {
  localStorage.setItem(DEMO_KEY, JSON.stringify(state))
}

function initialDemo(): DemoState {
  const now = '2026-03-02T21:00:00Z'
  return {
    statuses: [
      {
        id: 'c3000000-0000-4000-8000-000000000001',
        user_id: DEMO_USER,
        movie_id: 'a1000000-0000-4000-8000-000000000002',
        status: 'watched',
        rating: 8,
        watched_at: now,
        created_at: now,
      },
      {
        id: 'c3000000-0000-4000-8000-000000000002',
        user_id: DEMO_USER,
        movie_id: 'a1000000-0000-4000-8000-000000000004',
        status: 'watchlist',
        rating: null,
        watched_at: null,
        created_at: now,
      },
    ],
    lists: [
      {
        id: 'b2000000-0000-4000-8000-000000000001',
        user_id: DEMO_USER,
        name: 'Domingo en el sofá',
        description: 'Para decidir poco y ver algo bueno.',
        created_at: now,
      },
    ],
    items: [
      {
        id: 'd4000000-0000-4000-8000-000000000001',
        list_id: 'b2000000-0000-4000-8000-000000000001',
        movie_id: 'a1000000-0000-4000-8000-000000000003',
        position: 1,
        created_at: now,
      },
      {
        id: 'd4000000-0000-4000-8000-000000000002',
        list_id: 'b2000000-0000-4000-8000-000000000001',
        movie_id: 'a1000000-0000-4000-8000-000000000005',
        position: 2,
        created_at: now,
      },
    ],
  }
}
