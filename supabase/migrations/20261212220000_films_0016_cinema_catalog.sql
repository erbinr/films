-- Catálogo permanente de la cartelera de Cinemas NOS Forum Madeira.
-- Cada película del cartel con ficha TMDB entra en films_movies y no se borra nunca.
-- catalog_visible decide si sale en la lista principal del catálogo:
--   · las que están en cartelera (in_cinema) son visibles;
--   · las que entraron por la cartelera (catalog_source = 'cinema') y ya salieron se ocultan,
--     salvo que tengan alguna oferta en films_availability (streaming, alquiler o compra);
--   · en cuanto aparece una oferta, el trigger de films_availability la vuelve visible.
-- Las ocultas se siguen leyendo (búsqueda, ficha, Vistas): la RLS de films_movies no cambia.
-- Solo cambian de valor en las transiciones (entra/sale del cartel, aparece una oferta), para no
-- tocar updated_at en cada pasada: el refresco semanal ordena por updated_at.

alter table public.films_movies
  add column if not exists catalog_visible boolean not null default true,
  add column if not exists catalog_source text not null default 'catalog',
  add column if not exists in_cinema boolean not null default false,
  add column if not exists cinema_left_at timestamptz;

alter table public.films_movies
  drop constraint if exists films_movies_catalog_source_check;

alter table public.films_movies
  add constraint films_movies_catalog_source_check
  check (catalog_source in ('catalog', 'cinema'));

comment on column public.films_movies.catalog_visible is
  'Sale en la lista principal del catálogo. false = salió de cartelera sin oferta en ninguna plataforma; se encuentra buscando.';
comment on column public.films_movies.catalog_source is
  'Cómo entró: catalog (ingesta, búsqueda fuera, sugerencias) o cinema (cartelera NOS). Solo las cinema se ocultan solas.';
comment on column public.films_movies.in_cinema is
  'Está en el cartel actual de NOS Forum Madeira (con sesiones de hoy en adelante).';
comment on column public.films_movies.cinema_left_at is
  'Cuándo salió del cartel por última vez. null si nunca salió.';

-- Marca del último cartel volcado al catálogo (igual a fetched_at cuando está al día).
alter table public.films_cinema_bill
  add column if not exists catalog_synced_for timestamptz;

comment on column public.films_cinema_bill.catalog_synced_for is
  'fetched_at del último cartel volcado a films_movies. Si no coincide con fetched_at, el siguiente tick lo vuelca.';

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

-- Una oferta nueva (streaming, alquiler o compra, en cualquier país) vuelve visible la ficha.
-- security definer: films_availability también la escribe la materialización por país.
create or replace function films_private.films_availability_show_movie()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.films_movies
  set catalog_visible = true
  where id = new.movie_id
    and not catalog_visible;
  return null;
end;
$$;

revoke all on function films_private.films_availability_show_movie() from public;
revoke execute on function films_private.films_availability_show_movie() from anon;

drop trigger if exists films_availability_show_movie on public.films_availability;
create trigger films_availability_show_movie
after insert on public.films_availability
for each row
execute function films_private.films_availability_show_movie();

notify pgrst, 'reload schema';
