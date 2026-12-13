// Columnas que pinta el cliente. `watch_providers` (caché de TMDB para todas las regiones) se queda fuera:
// la usa solo el Worker y era más del 80 % del peso de la respuesta.
// Módulo sin imports ni efectos: lo pueden importar los tests sin arrastrar `@/lib/supabase`.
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
  'cinema_first_seen_at',
] as const

export const AVAILABILITY_COLUMNS = 'id, movie_id, provider, type, price_eur, url, country, checked_at'
export const MOVIE_SELECT = `${MOVIE_COLUMNS.join(', ')}, films_availability(${AVAILABILITY_COLUMNS})`
