-- Films 0019: «pasó por la cartelera de NOS o por el cine» (cinema_first_seen_at).
-- Solo films_*. catalog_source sigue siendo el ORIGEN de la ficha y no se toca.
-- cinema_left_at = cuándo salió por última vez. cinema_first_seen_at = primera vez que se sabe que
-- estuvo en cartelera o que se vio en un cine; no vuelve a null.

alter table public.films_movies
  add column if not exists cinema_first_seen_at timestamptz;

comment on column public.films_movies.cinema_first_seen_at is
  'Primera vez que se sabe que la ficha estuvo en la cartelera de NOS o que se vio en un cine. No se vuelve a poner a null.';

-- Backfill sin tocar updated_at (las fichas cinema lo tienen atrasado a propósito para el refresco semanal).
-- Rutas JSON reales: films_cinema_bill.films[].movie.tmdb_id y films_cinema_bill.tmdb_cache -> {clave: {movie: {tmdb_id}, at}}.
alter table public.films_movies disable trigger films_movies_touch_updated_at;

update public.films_movies as m
set cinema_first_seen_at = coalesce(
  (select (min(e.watched_on))::timestamp at time zone 'Atlantic/Madeira'
     from public.films_watch_events e where e.movie_id = m.id and e.venue = 'cinema'),
  case when m.catalog_source = 'cinema' then m.created_at end,
  pg_catalog.now()
)
where m.cinema_first_seen_at is null
  and (
    m.catalog_source = 'cinema'
    or m.in_cinema
    or m.cinema_left_at is not null
    or exists (select 1 from public.films_watch_events e where e.movie_id = m.id and e.venue = 'cinema')
    or m.tmdb_id in (
      select (x -> 'movie' ->> 'tmdb_id')::integer
      from public.films_cinema_bill b, pg_catalog.jsonb_array_elements(b.films) x
      union
      select (e.value -> 'movie' ->> 'tmdb_id')::integer
      from public.films_cinema_bill b, pg_catalog.jsonb_each(b.tmdb_cache) e
    )
  );

alter table public.films_movies enable trigger films_movies_touch_updated_at;

-- Fichas nuevas cuyo tmdb_id ya pasó por el cartel o por su caché TMDB.
create schema if not exists films_private;

create or replace function films_private.films_movies_cinema_seen_on_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cinema_first_seen_at is null and new.tmdb_id is not null and (
    exists (
      select 1
      from public.films_cinema_bill as b, pg_catalog.jsonb_array_elements(b.films) as x
      where (x -> 'movie' ->> 'tmdb_id')::integer = new.tmdb_id
    )
    or exists (
      select 1
      from public.films_cinema_bill as b, pg_catalog.jsonb_each(b.tmdb_cache) as e
      where (e.value -> 'movie' ->> 'tmdb_id')::integer = new.tmdb_id
    )
  ) then
    new.cinema_first_seen_at := pg_catalog.now();
  end if;
  return new;
end;
$$;

revoke all on function films_private.films_movies_cinema_seen_on_insert() from public;
revoke execute on function films_private.films_movies_cinema_seen_on_insert() from anon;

drop trigger if exists films_movies_cinema_seen_on_insert on public.films_movies;
create trigger films_movies_cinema_seen_on_insert
before insert on public.films_movies
for each row
execute function films_private.films_movies_cinema_seen_on_insert();

-- Una visita registrada a un cine (cualquiera) marca la ficha.
create or replace function films_private.films_watch_event_cinema_seen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.films_movies
  set cinema_first_seen_at = (new.watched_on::timestamp at time zone 'Atlantic/Madeira')
  where id = new.movie_id and cinema_first_seen_at is null;
  return null;
end;
$$;

revoke all on function films_private.films_watch_event_cinema_seen() from public;
revoke execute on function films_private.films_watch_event_cinema_seen() from anon;

drop trigger if exists films_watch_events_cinema_seen on public.films_watch_events;
create trigger films_watch_events_cinema_seen
after insert or update of venue on public.films_watch_events
for each row
when (new.venue = 'cinema')
execute function films_private.films_watch_event_cinema_seen();

-- Sync v3: igual que la 0017; solo marca cinema_first_seen_at (en el INSERT y en las fichas que ya existían).
create or replace function public.films_cinema_catalog_sync(p_movies jsonb, p_on_bill integer[])
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_inserted integer := 0;
  v_entered integer := 0;
  v_rated integer := 0;
  v_left integer := 0;
  v_hidden integer := 0;
begin
  if pg_catalog.jsonb_typeof(p_movies) is distinct from 'array' then
    raise exception 'p_movies debe ser un array';
  end if;

  insert into public.films_movies (
    tmdb_id, imdb_id, title, original_title, original_language, title_es, title_pt, title_en,
    year, runtime, genres, overview, poster_url, trailer_url, imdb_rating, rt_score, metascore,
    tmdb_vote_average, director, country_code,
    catalog_source, catalog_visible, in_cinema, updated_at, cinema_first_seen_at
  )
  select
    r.tmdb_id, r.imdb_id, r.title, r.original_title, r.original_language, r.title_es, r.title_pt, r.title_en,
    r.year, r.runtime, coalesce(r.genres, '{}'::text[]), r.overview, r.poster_url, r.trailer_url,
    r.imdb_rating, r.rt_score, r.metascore, r.tmdb_vote_average, r.director, r.country_code,
    'cinema',
    -- Visible si está en el cartel. Con el cartel vacío no se oculta nada, tampoco al insertar.
    r.tmdb_id = any(coalesce(p_on_bill, '{}'::integer[])) or coalesce(pg_catalog.cardinality(p_on_bill), 0) = 0,
    r.tmdb_id = any(coalesce(p_on_bill, '{}'::integer[])),
    v_now - interval '7 days',
    v_now
  from pg_catalog.jsonb_to_recordset(p_movies) as r(
    tmdb_id integer, imdb_id text, title text, original_title text, original_language text,
    title_es text, title_pt text, title_en text, year integer, runtime integer, genres text[],
    overview text, poster_url text, trailer_url text, imdb_rating numeric, rt_score integer,
    metascore smallint, tmdb_vote_average numeric, director text, country_code text
  )
  where r.tmdb_id is not null and pg_catalog.btrim(coalesce(r.title, '')) <> ''
  on conflict do nothing;
  get diagnostics v_inserted = row_count;

  -- Las fichas que ya existían (entraron por catálogo) también pasaron por la cartelera.
  update public.films_movies as m
  set cinema_first_seen_at = v_now
  from pg_catalog.jsonb_to_recordset(p_movies) as r(tmdb_id integer)
  where m.tmdb_id = r.tmdb_id and m.cinema_first_seen_at is null;

  if coalesce(pg_catalog.cardinality(p_on_bill), 0) = 0 then
    return pg_catalog.jsonb_build_object('inserted', v_inserted, 'entered', 0, 'rated', 0, 'left', 0, 'hidden', 0);
  end if;

  update public.films_movies as m
  set in_cinema = true, catalog_visible = true
  where m.tmdb_id = any(p_on_bill)
    and (not m.in_cinema or not m.catalog_visible);
  get diagnostics v_entered = row_count;

  update public.films_movies as m
  set imdb_rating = coalesce(m.imdb_rating, r.imdb_rating),
      rt_score = coalesce(m.rt_score, r.rt_score),
      metascore = coalesce(m.metascore, r.metascore)
  from pg_catalog.jsonb_to_recordset(p_movies) as r(tmdb_id integer, imdb_rating numeric, rt_score integer, metascore smallint)
  where m.tmdb_id = r.tmdb_id
    and m.tmdb_id = any(p_on_bill)
    and ((m.imdb_rating is null and r.imdb_rating is not null)
      or (m.rt_score is null and r.rt_score is not null)
      or (m.metascore is null and r.metascore is not null));
  get diagnostics v_rated = row_count;

  update public.films_movies as m
  set in_cinema = false, cinema_left_at = v_now
  where m.in_cinema
    and not (m.tmdb_id = any(p_on_bill));
  get diagnostics v_left = row_count;

  update public.films_movies as m
  set catalog_visible = false
  where m.catalog_source = 'cinema'
    and m.catalog_visible
    and not m.in_cinema
    and not exists (select 1 from public.films_availability as a where a.movie_id = m.id);
  get diagnostics v_hidden = row_count;

  return pg_catalog.jsonb_build_object(
    'inserted', v_inserted, 'entered', v_entered, 'rated', v_rated, 'left', v_left, 'hidden', v_hidden
  );
end;
$$;

revoke all on function public.films_cinema_catalog_sync(jsonb, integer[]) from public;
revoke execute on function public.films_cinema_catalog_sync(jsonb, integer[]) from anon;
revoke execute on function public.films_cinema_catalog_sync(jsonb, integer[]) from authenticated;
grant execute on function public.films_cinema_catalog_sync(jsonb, integer[]) to service_role;

notify pgrst, 'reload schema';
