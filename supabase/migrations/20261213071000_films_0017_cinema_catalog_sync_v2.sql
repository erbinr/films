-- Corrige films_cinema_catalog_sync tal como quedó aplicada con la 0016 (versión anterior del PR 19).
-- Solo cambia la función; columnas, trigger y permisos de la 0016 siguen igual.
-- Cambios:
--   · Las fichas nuevas entran con updated_at de hace 7 días, para que el refresco semanal (fichas de
--     más de 6 días) las complete en su siguiente pasada.
--   · p_movies puede traer fichas de carteles anteriores (caché TMDB del cine) que no están en p_on_bill:
--     entran ya fuera de cartelera y ocultas, sin un UPDATE posterior que toque updated_at.
--   · Con el cartel vacío no se oculta nada, tampoco al insertar.

-- La llama el Worker (service role) al cerrar cada cartel. Una sola petición:
-- 1. inserta las que faltan (sin pisar fichas existentes). p_movies trae el cartel y también las fichas
--    de carteles anteriores (caché TMDB del cine); estas últimas, al no estar en p_on_bill, entran ya
--    fuera de cartelera y ocultas. Las nuevas llevan updated_at de hace 7 días para que el refresco
--    semanal (fichas de más de 6 días) las complete en su siguiente pasada;
-- 2. marca en cartelera y visibles las del cartel;
-- 3. completa notas IMDb/RT/Metascore que falten con las del cartel;
-- 4. marca fuera de cartelera las que ya no están;
-- 5. oculta las de origen cinema fuera de cartelera y sin ninguna oferta.
-- Con p_on_bill vacío (NOS caído o cartel vacío) solo inserta: no oculta nada.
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
    catalog_source, catalog_visible, in_cinema, updated_at
  )
  select
    r.tmdb_id, r.imdb_id, r.title, r.original_title, r.original_language, r.title_es, r.title_pt, r.title_en,
    r.year, r.runtime, coalesce(r.genres, '{}'::text[]), r.overview, r.poster_url, r.trailer_url,
    r.imdb_rating, r.rt_score, r.metascore, r.tmdb_vote_average, r.director, r.country_code,
    'cinema',
    -- Visible si está en el cartel. Con el cartel vacío no se oculta nada, tampoco al insertar.
    r.tmdb_id = any(coalesce(p_on_bill, '{}'::integer[])) or coalesce(pg_catalog.cardinality(p_on_bill), 0) = 0,
    r.tmdb_id = any(coalesce(p_on_bill, '{}'::integer[])),
    v_now - interval '7 days'
  from pg_catalog.jsonb_to_recordset(p_movies) as r(
    tmdb_id integer, imdb_id text, title text, original_title text, original_language text,
    title_es text, title_pt text, title_en text, year integer, runtime integer, genres text[],
    overview text, poster_url text, trailer_url text, imdb_rating numeric, rt_score integer,
    metascore smallint, tmdb_vote_average numeric, director text, country_code text
  )
  where r.tmdb_id is not null and pg_catalog.btrim(coalesce(r.title, '')) <> ''
  on conflict do nothing;
  get diagnostics v_inserted = row_count;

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

revoke all on function public.films_cinema_catalog_sync(jsonb, integer[]) from public;
revoke execute on function public.films_cinema_catalog_sync(jsonb, integer[]) from anon;
revoke execute on function public.films_cinema_catalog_sync(jsonb, integer[]) from authenticated;
grant execute on function public.films_cinema_catalog_sync(jsonb, integer[]) to service_role;

notify pgrst, 'reload schema';
