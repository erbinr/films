-- Cartel de Cinemas NOS Forum Madeira. Lo escribe el Worker (service role).
-- Lo lee cualquiera, también sin cuenta. No toca tablas de Bucky.

create table public.films_cinema_bill (
  theater_id text primary key,
  theater_name text not null,
  theater_slug text not null,
  city text not null,
  source_url text not null,
  films jsonb not null default '[]'::jsonb,
  fetched_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint films_cinema_bill_films_array check (jsonb_typeof(films) = 'array'),
  constraint films_cinema_bill_name_check check (char_length(btrim(theater_name)) > 0)
);

comment on table public.films_cinema_bill is
  'Cartel cacheado de un cine NOS. films es un array: ficha NOS, movie_id de films_movies si TMDB coincidió, y sesiones.';

create trigger films_cinema_bill_touch_updated_at
before update on public.films_cinema_bill
for each row
execute function films_private.touch_updated_at();

alter table public.films_cinema_bill enable row level security;

drop policy if exists films_cinema_bill_select on public.films_cinema_bill;
create policy films_cinema_bill_select
on public.films_cinema_bill
for select
to anon, authenticated
using (true);

revoke all on table public.films_cinema_bill from anon, authenticated;
grant select on table public.films_cinema_bill to anon, authenticated;
grant select, insert, update, delete on table public.films_cinema_bill to service_role;
