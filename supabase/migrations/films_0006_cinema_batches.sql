-- Cartel por tandas, y fuera del catálogo las tres fichas que coló el refresh de 0.6.0.
-- La caché de TMDB vive en films_cinema_bill.tmdb_cache. No se escribe films_movies.

alter table public.films_cinema_bill
  add column if not exists phase text not null default 'ready',
  add column if not exists queue jsonb not null default '[]'::jsonb,
  add column if not exists seen jsonb not null default '[]'::jsonb,
  add column if not exists tmdb_cache jsonb not null default '{}'::jsonb;

alter table public.films_cinema_bill
  alter column fetched_at drop not null;

alter table public.films_cinema_bill
  drop constraint if exists films_cinema_bill_phase_check;

alter table public.films_cinema_bill
  add constraint films_cinema_bill_phase_check
  check (phase in ('ready', 'sessions', 'enrich'));

comment on column public.films_cinema_bill.phase is
  'ready: cartel cerrado. sessions: faltan horarios NOS. enrich: faltan fichas TMDB.';
comment on column public.films_cinema_bill.tmdb_cache is
  'Coincidencias TMDB del cine, para no repetirlas. No entra en el catálogo.';

-- El refresh de 0.6.0 insertó estas tres en films_movies. El catálogo no las quiere.
delete from public.films_movies
where title ilike '%bts world tour arirang in jakarta%'
   or original_title ilike '%bts world tour arirang in jakarta%'
   or title ilike '%bts world tour arirang in kaohsiung%'
   or original_title ilike '%bts world tour arirang in kaohsiung%'
   or lower(btrim(title)) = 'wild horse nine'
   or lower(btrim(original_title)) = 'wild horse nine';
