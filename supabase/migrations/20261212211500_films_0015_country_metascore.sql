-- País de producción y Metascore en la ficha del catálogo.
-- El Worker los rellena: el país desde TMDB (origin_country / production_countries)
-- y el Metascore desde OMDb. Las fichas existentes se completan con el refresco semanal.

alter table public.films_movies
  add column if not exists country_code text,
  add column if not exists metascore smallint;

alter table public.films_movies
  drop constraint if exists films_movies_country_code_check;

alter table public.films_movies
  add constraint films_movies_country_code_check
  check (country_code is null or country_code ~ '^[A-Z]{2}$');

alter table public.films_movies
  drop constraint if exists films_movies_metascore_check;

alter table public.films_movies
  add constraint films_movies_metascore_check
  check (metascore is null or metascore between 0 and 100);

comment on column public.films_movies.country_code is
  'País de producción principal (ISO 3166-1 alfa-2). Lo rellena el Worker desde TMDB.';

comment on column public.films_movies.metascore is
  'Metascore de Metacritic (0-100) vía OMDb. Se muestra solo si no hay IMDb ni Rotten Tomatoes.';

notify pgrst, 'reload schema';
