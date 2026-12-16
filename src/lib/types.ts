export type AvailabilityType = 'subscription' | 'rent' | 'buy'
export type WatchStatus = 'watched' | 'watchlist' | 'not_interested'
export type Shelf = 'sala' | 'vistas' | 'ocultas'
export type SortKey = 'added' | 'title' | 'imdb' | 'rt' | 'year' | 'runtime'

export type CastMember = {
  tmdb_id: number
  name: string
  character: string | null
  profile_url: string | null
  order: number
}

export type Movie = {
  id: string
  tmdb_id: number | null
  imdb_id: string | null
  title: string
  original_title: string | null
  original_language: string | null
  title_es: string | null
  title_pt: string | null
  title_en: string | null
  year: number | null
  // País de producción principal (ISO alfa-2).
  country_code: string | null
  genres: string[]
  runtime: number | null
  overview: string | null
  poster_url: string | null
  backdrop_url: string | null
  trailer_url: string | null
  imdb_rating: number | null
  rt_score: number | null
  metascore: number | null
  tmdb_vote_average: number | null
  director: string | null
  main_cast: CastMember[] | null
  created_at: string | null
  // false = salió de la cartelera de NOS sin oferta en ninguna plataforma: fuera de la lista principal,
  // pero se encuentra buscando y su ficha se abre. Ver supabase/migrations/…_films_0016_cinema_catalog.sql.
  catalog_visible: boolean
  // Cómo entró: 'cinema' (cartelera NOS) o 'catalog' (todo lo demás). Solo las 'cinema' se ocultan solas.
  catalog_source: 'catalog' | 'cinema'
  // Está ahora en la cartelera de NOS Forum Madeira.
  in_cinema: boolean
  // Cuándo salió de cartelera por última vez (null si nunca salió).
  cinema_left_at: string | null
  // Primera vez que se supo que estuvo en la cartelera de NOS o que se vio en un cine (nunca vuelve a null).
  cinema_first_seen_at: string | null
}

export type Availability = {
  id: string
  movie_id: string
  provider: string
  type: AvailabilityType
  price_eur: number | null
  url: string | null
  country: string
  checked_at: string
}

export type MovieDetails = Movie & { availability: Availability[] }

export type Suggestion = {
  date: string
  movie_id: string
  position: number
  reason: string
}

export type UserStatus = {
  id: string
  user_id: string
  movie_id: string
  status: WatchStatus
  rating: number | null
  watched_at: string | null
  created_at: string
}

export type FilmList = {
  id: string
  user_id: string
  name: string
  description: string | null
  created_at: string
}

export type ListItem = {
  id: string
  list_id: string
  movie_id: string
  position: number
  created_at: string
}

export type CatalogSnapshot = {
  movies: MovieDetails[]
  suggestions: Suggestion[]
  statuses: UserStatus[]
  partnerStatuses: UserStatus[]
  lists: FilmList[]
  items: ListItem[]
}

export type AvailabilityChange = {
  id: string
  movie_id: string
  country: string
  provider: string
  type: string
  change: 'arrived' | 'left'
  detected_at: string
}

export type SessionUser = {
  id: string
  email: string
  name: string
  avatarUrl: string | null
  demo: boolean
}

export type CatalogFilters = {
  q: string
  provider: string
  genre: string
  minImdb: number | null
  minRt: number | null
  /** Duración máxima en minutos; las películas sin duración conocida no pasan el filtro. */
  maxRuntime: number | null
  type: '' | AvailabilityType
  /** Cartelera de NOS: 'now' = en cines ahora; 'all' = todas las que pasaron por el cine, también las ocultas. */
  cinema: '' | CinemaFilter
  sort: SortKey
}

export type CinemaFilter = 'now' | 'all'
