-- Films 0018: recuento anual mejorado (casa + cine, favoritos por puntuación + cantidad).
-- Solo reemplaza films_wrapped; mantiene todos los campos previos y añade home_movies y avg_rating.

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
  -- Un visionado del hogar = misma película el mismo día (si hubo cine y casa el mismo día, gana cine).
  viewings as (
    select distinct on (movie_id, watched_on) movie_id, watched_on, venue, cinema_name, runtime, genres, director, original_language
    from ev
    order by movie_id, watched_on, venue asc
  ),
  ratings as (
    select s.movie_id, avg(s.rating)::numeric(4, 1) as rating
    from public.films_user_status as s
    where s.user_id in (select user_id from people) and s.rating is not null
      and s.movie_id in (select movie_id from viewings)
    group by s.movie_id
  ),
  -- Cruce de cantidad vista con puntuación, priorizando puntuación.
  genre_counts as (
    select
      g as genre,
      count(distinct v.movie_id) as n,
      round(avg(r.rating), 1)::numeric(4, 1) as avg_rating
    from (select distinct movie_id, genres from viewings) as v
    cross join unnest(v.genres) as g
    left join ratings as r on r.movie_id = v.movie_id
    group by g
    order by
      case when avg(r.rating) is not null then avg(r.rating) + (ln(count(distinct v.movie_id)) / ln(2)) * 0.45 else -1 end desc,
      n desc,
      g
    limit 5
  ),
  director_counts as (
    select
      v.director,
      count(distinct v.movie_id) as n,
      round(avg(r.rating), 1)::numeric(4, 1) as avg_rating
    from (select distinct movie_id, director from viewings where director is not null) as v
    left join ratings as r on r.movie_id = v.movie_id
    group by v.director
    order by
      case when avg(r.rating) is not null then avg(r.rating) + (ln(count(distinct v.movie_id)) / ln(2)) * 0.45 else -1 end desc,
      n desc,
      v.director
    limit 5
  ),
  months as (
    select extract(month from watched_on)::int as month, count(*) as views, coalesce(sum(runtime), 0) as minutes
    from viewings group by 1 order by 1
  )
  select jsonb_build_object(
    'year', p_year,
    'scope', p_scope,
    'movies', (select count(distinct movie_id) from viewings),
    'home_movies', (select count(distinct movie_id) from viewings where venue = 'home'),
    'cinema_movies', (select count(distinct movie_id) from viewings where venue = 'cinema'),
    'views', (select count(*) from viewings),
    'minutes', (select coalesce(sum(runtime), 0) from viewings),
    'cinema_visits', (select count(distinct (watched_on, cinema_name)) from viewings where venue = 'cinema'),
    'together_views', (select count(distinct session_id) from ev where session_id is not null),
    'top_genres', (select coalesce(jsonb_agg(jsonb_build_object('genre', genre, 'movies', n, 'avg_rating', avg_rating)), '[]') from genre_counts),
    'top_directors', (select coalesce(jsonb_agg(jsonb_build_object('director', director, 'movies', n, 'avg_rating', avg_rating)), '[]') from director_counts),
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', month, 'views', views, 'minutes', minutes)), '[]') from months),
    'languages', (select coalesce(jsonb_object_agg(original_language, n), '{}') from (
      select original_language, count(distinct movie_id) as n from viewings where original_language is not null group by 1
    ) as l),
    'top_rated', (select coalesce(jsonb_agg(jsonb_build_object('movie_id', movie_id, 'rating', rating) order by rating desc, movie_id), '[]')
                  from (select * from ratings order by rating desc, movie_id limit 5) as r),
    'longest', (select jsonb_build_object('movie_id', movie_id, 'runtime', runtime) from viewings where runtime is not null order by runtime desc limit 1),
    'first', (select jsonb_build_object('movie_id', movie_id, 'date', watched_on) from viewings order by watched_on, movie_id limit 1),
    'last', (select jsonb_build_object('movie_id', movie_id, 'date', watched_on) from viewings order by watched_on desc, movie_id limit 1)
  )
$$;

revoke all on function public.films_wrapped(int, text) from public;
revoke execute on function public.films_wrapped(int, text) from anon;
grant execute on function public.films_wrapped(int, text) to authenticated;

notify pgrst, 'reload schema';
