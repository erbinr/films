-- Films 0013: diario de visionados para el wrapped anual.
-- Solo films_*. Añade una tabla y funciones; no toca ni borra datos existentes.
--
-- films_user_status sigue siendo el estado actual (vista / para ver / nota).
-- films_watch_events registra cada vez que alguien ve una película (en casa o en el cine).
-- Marcar como vista con «La vi hoy» crea un evento; cambiar la nota o marcar algo visto
-- hace tiempo no lo crea, así el wrapped solo cuenta visionados reales.

create table if not exists public.films_watch_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  movie_id uuid not null references public.films_movies (id) on delete cascade,
  watched_on date not null,
  venue text not null default 'home' check (venue in ('home', 'cinema')),
  cinema_name text,
  -- Mismo valor para todos los que la vieron juntos («la vimos juntos»).
  session_id uuid,
  created_at timestamptz not null default now(),
  check (venue = 'cinema' or cinema_name is null)
);

create index if not exists films_watch_events_user_day_idx on public.films_watch_events (user_id, watched_on);
create index if not exists films_watch_events_movie_id_idx on public.films_watch_events (movie_id);

alter table public.films_watch_events enable row level security;

drop policy if exists films_watch_events_select on public.films_watch_events;
create policy films_watch_events_select on public.films_watch_events
for select to authenticated
using ((select auth.uid()) = user_id or user_id in (select public.films_household_members()));

drop policy if exists films_watch_events_insert on public.films_watch_events;
create policy films_watch_events_insert on public.films_watch_events
for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists films_watch_events_update on public.films_watch_events;
create policy films_watch_events_update on public.films_watch_events
for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists films_watch_events_delete on public.films_watch_events;
create policy films_watch_events_delete on public.films_watch_events
for delete to authenticated
using ((select auth.uid()) = user_id);

revoke all on table public.films_watch_events from anon, public;

-- Los default privileges dan permisos a anon sobre la tabla nueva; se le quitan.
revoke all on table public.films_watch_events from anon, public;

-- «La vimos juntos» con fecha: marca vista y registra el visionado para los miembros elegidos
-- que lo permitan, con el mismo session_id. Devuelve a quién se le ha registrado.
create or replace function public.films_log_watch_together(
  p_movie uuid,
  p_watched_on date,
  p_venue text,
  p_cinema_name text,
  p_session uuid,
  p_members uuid[]
)
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Hay que iniciar sesión.';
  end if;
  if p_session is null then
    raise exception 'Falta la sesión del visionado.';
  end if;
  return query
  insert into public.films_watch_events (user_id, movie_id, watched_on, venue, cinema_name, session_id)
  select p.user_id, p_movie, p_watched_on, coalesce(p_venue, 'home'),
         case when p_venue = 'cinema' then p_cinema_name end, p_session
  from public.films_profiles as p
  where p.user_id = any (p_members)
    and p.user_id <> (select auth.uid())
    and p.household_can_mark
    and p.user_id in (select public.films_household_members())
    -- Reintentos sin red: si ya está apuntado para esa sesión, no se duplica.
    and not exists (
      select 1 from public.films_watch_events as e
      where e.user_id = p.user_id and e.movie_id = p_movie and e.session_id = p_session
    )
  returning user_id;
end;
$$;

revoke all on function public.films_log_watch_together(uuid, date, text, text, uuid, uuid[]) from public;
revoke execute on function public.films_log_watch_together(uuid, date, text, text, uuid, uuid[]) from anon;
grant execute on function public.films_log_watch_together(uuid, date, text, text, uuid, uuid[]) to authenticated;

-- Resumen del año. p_scope = 'me' (solo yo) u 'household' (unión del hogar sin duplicados:
-- una película vista por los dos cuenta una vez; un visionado juntos cuenta una vez en minutos;
-- una ida al cine es un día y un cine distintos).
create or replace function public.films_wrapped(p_year int, p_scope text default 'me')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with people as (
    select (select auth.uid()) as user_id
    union
    select m from public.films_household_members() as m where p_scope = 'household'
  ),
  ev as (
    select e.*, m.runtime, m.genres, m.director, m.original_language
    from public.films_watch_events as e
    join public.films_movies as m on m.id = e.movie_id
    where e.user_id in (select user_id from people)
      and e.watched_on >= make_date(p_year, 1, 1)
      and e.watched_on < make_date(p_year + 1, 1, 1)
  ),
  -- Un visionado del hogar = misma película el mismo día (o misma sesión).
  viewings as (
    select distinct on (movie_id, watched_on) movie_id, watched_on, venue, cinema_name, runtime, genres, director, original_language
    from ev
    order by movie_id, watched_on, venue desc
  ),
  genre_counts as (
    select g as genre, count(distinct movie_id) as n
    from viewings, unnest(genres) as g
    group by g order by n desc, g limit 5
  ),
  director_counts as (
    select director, count(distinct movie_id) as n
    from viewings where director is not null
    group by director order by n desc, director limit 5
  ),
  months as (
    select extract(month from watched_on)::int as month, count(*) as views, coalesce(sum(runtime), 0) as minutes
    from viewings group by 1 order by 1
  ),
  ratings as (
    select s.movie_id, avg(s.rating)::numeric(4, 1) as rating
    from public.films_user_status as s
    where s.user_id in (select user_id from people) and s.rating is not null
      and s.movie_id in (select movie_id from viewings)
    group by s.movie_id
  )
  select jsonb_build_object(
    'year', p_year,
    'scope', p_scope,
    'movies', (select count(distinct movie_id) from viewings),
    'views', (select count(*) from viewings),
    'minutes', (select coalesce(sum(runtime), 0) from viewings),
    'cinema_visits', (select count(distinct (watched_on, cinema_name)) from viewings where venue = 'cinema'),
    'cinema_movies', (select count(distinct movie_id) from viewings where venue = 'cinema'),
    'together_views', (select count(distinct session_id) from ev where session_id is not null),
    'top_genres', (select coalesce(jsonb_agg(jsonb_build_object('genre', genre, 'movies', n)), '[]') from genre_counts),
    'top_directors', (select coalesce(jsonb_agg(jsonb_build_object('director', director, 'movies', n)), '[]') from director_counts),
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', month, 'views', views, 'minutes', minutes)), '[]') from months),
    'languages', (select coalesce(jsonb_object_agg(original_language, n), '{}') from (
      select original_language, count(distinct movie_id) as n from viewings where original_language is not null group by 1
    ) as l),
    'top_rated', (select coalesce(jsonb_agg(jsonb_build_object('movie_id', movie_id, 'rating', rating) order by rating desc), '[]')
                  from (select * from ratings order by rating desc limit 5) as r),
    'longest', (select jsonb_build_object('movie_id', movie_id, 'runtime', runtime) from viewings where runtime is not null order by runtime desc limit 1),
    'first', (select jsonb_build_object('movie_id', movie_id, 'date', watched_on) from viewings order by watched_on, movie_id limit 1),
    'last', (select jsonb_build_object('movie_id', movie_id, 'date', watched_on) from viewings order by watched_on desc, movie_id limit 1)
  )
$$;

revoke all on function public.films_wrapped(int, text) from public;
revoke execute on function public.films_wrapped(int, text) from anon;
grant execute on function public.films_wrapped(int, text) to authenticated;

notify pgrst, 'reload schema';
