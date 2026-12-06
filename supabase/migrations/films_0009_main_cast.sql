-- Reparto principal (hasta 6 créditos de TMDB, en orden de cartel).
-- Solo añade una columna. No borra datos.

alter table public.films_movies
  add column if not exists main_cast jsonb;

comment on column public.films_movies.main_cast is
  'Hasta 6 actores principales de TMDB credits.cast, en orden de cartel: [{tmdb_id, name, character, profile_url, order}]. null = aún no pedido a TMDB; [] = sin créditos de interpretación.';
