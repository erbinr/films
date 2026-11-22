-- Filmes (films.erbinr.com)
-- Tablas nuevas del catálogo personal. Prefijo films_.
-- No toca las tablas de Bucky: public.user, session, account, verification,
-- profiles, accounts, categories, payment_methods, recurring_rules, transactions,
-- fx_rates, crypto_holdings, invite_codes, invite_redemptions, ingest_tokens, _migrations.
--
-- Lectura del catálogo: anon y authenticated.
-- Escritura del catálogo: solo el service role (el Worker) o el SQL editor (postgres),
-- que saltan RLS. No hay políticas de escritura para usuarios.
-- Estado y listas: cada persona solo ve y cambia sus filas.

create schema if not exists films_private;

revoke all on schema films_private from public;
grant usage on schema films_private to authenticated, service_role;

create or replace function films_private.touch_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

revoke all on function films_private.touch_updated_at() from public;
grant execute on function films_private.touch_updated_at() to authenticated, service_role;

create table public.films_movies (
  id uuid primary key default gen_random_uuid(),
  tmdb_id integer,
  imdb_id text,
  title text not null,
  original_title text,
  title_pt text,
  year integer,
  genres text[] not null default '{}',
  runtime integer,
  overview text,
  poster_url text,
  backdrop_url text,
  trailer_url text,
  imdb_rating numeric(3, 1),
  rt_score integer,
  tmdb_vote_average numeric(3, 1),
  director text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint films_movies_tmdb_id_key unique (tmdb_id),
  constraint films_movies_imdb_id_key unique (imdb_id),
  constraint films_movies_title_check check (char_length(btrim(title)) > 0),
  constraint films_movies_year_check check (year is null or year between 1888 and 2100),
  constraint films_movies_runtime_check check (runtime is null or (runtime between 1 and 1000)),
  constraint films_movies_imdb_rating_check check (imdb_rating is null or imdb_rating between 0 and 10),
  constraint films_movies_rt_score_check check (rt_score is null or rt_score between 0 and 100),
  constraint films_movies_tmdb_vote_check check (tmdb_vote_average is null or tmdb_vote_average between 0 and 10),
  constraint films_movies_imdb_id_check check (imdb_id is null or imdb_id ~ '^tt[0-9]{7,8}$')
);

comment on table public.films_movies is
  'Catálogo global. El Worker rellena la ficha desde TMDB. IMDb y RT los aporta quien ingesta; tmdb_vote_average es el respaldo.';

comment on column public.films_movies.tmdb_vote_average is
  'Media de votos de TMDB (0-10). Se muestra solo si no hay IMDb ni Rotten Tomatoes.';

create index films_movies_updated_at_idx on public.films_movies (updated_at);

create trigger films_movies_touch_updated_at
before update on public.films_movies
for each row
execute function films_private.touch_updated_at();

create table public.films_availability (
  id uuid primary key default gen_random_uuid(),
  movie_id uuid not null references public.films_movies (id) on delete cascade,
  provider text not null,
  type text not null,
  price_eur numeric(8, 2),
  url text,
  country text not null default 'PT',
  checked_at timestamptz not null default now(),
  constraint films_availability_provider_check check (provider ~ '^[a-z][a-z0-9_]{0,40}$'),
  constraint films_availability_type_check check (type in ('subscription', 'rent', 'buy')),
  constraint films_availability_price_check check (price_eur is null or price_eur >= 0),
  constraint films_availability_country_check check (country ~ '^[A-Z]{2}$'),
  constraint films_availability_url_check check (url is null or url ~ '^https://'),
  constraint films_availability_offer_key unique (movie_id, provider, type, country)
);

comment on column public.films_availability.provider is
  'Slug extensible. El Worker mapea TMDB/JustWatch a netflix, prime, appletv_plus y appletv_store.';

create index films_availability_movie_id_idx on public.films_availability (movie_id);

create table public.films_daily_suggestions (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  movie_id uuid not null references public.films_movies (id) on delete cascade,
  position integer not null,
  reason text not null,
  constraint films_daily_suggestions_position_check check (position between 1 and 20),
  constraint films_daily_suggestions_reason_check check (char_length(btrim(reason)) between 1 and 280),
  constraint films_daily_suggestions_date_movie_key unique (date, movie_id),
  constraint films_daily_suggestions_date_position_key unique (date, position)
);

create index films_daily_suggestions_date_idx on public.films_daily_suggestions (date);

-- Una fila por persona y película. status es watched o watchlist, no las dos a la vez.
create table public.films_user_status (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  movie_id uuid not null references public.films_movies (id) on delete cascade,
  status text not null,
  rating smallint,
  watched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint films_user_status_status_check check (status in ('watched', 'watchlist')),
  constraint films_user_status_rating_check check (rating is null or rating between 1 and 5),
  constraint films_user_status_user_movie_key unique (user_id, movie_id)
);

create index films_user_status_user_id_idx on public.films_user_status (user_id, status);

create trigger films_user_status_touch_updated_at
before update on public.films_user_status
for each row
execute function films_private.touch_updated_at();

create table public.films_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint films_lists_name_check check (char_length(btrim(name)) between 1 and 80),
  constraint films_lists_description_check check (description is null or char_length(description) <= 400)
);

create index films_lists_user_id_idx on public.films_lists (user_id);

create trigger films_lists_touch_updated_at
before update on public.films_lists
for each row
execute function films_private.touch_updated_at();

create table public.films_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.films_lists (id) on delete cascade,
  movie_id uuid not null references public.films_movies (id) on delete cascade,
  position integer not null default 1,
  created_at timestamptz not null default now(),
  constraint films_list_items_position_check check (position >= 1),
  constraint films_list_items_list_movie_key unique (list_id, movie_id)
);

create index films_list_items_list_id_idx on public.films_list_items (list_id);
create index films_list_items_movie_id_idx on public.films_list_items (movie_id);

alter table public.films_movies enable row level security;
alter table public.films_availability enable row level security;
alter table public.films_daily_suggestions enable row level security;
alter table public.films_user_status enable row level security;
alter table public.films_lists enable row level security;
alter table public.films_list_items enable row level security;

create policy films_movies_select
on public.films_movies
for select
to anon, authenticated
using (true);

create policy films_availability_select
on public.films_availability
for select
to anon, authenticated
using (true);

create policy films_daily_suggestions_select
on public.films_daily_suggestions
for select
to anon, authenticated
using (true);

create policy films_user_status_select
on public.films_user_status
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy films_user_status_insert
on public.films_user_status
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy films_user_status_update
on public.films_user_status
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy films_user_status_delete
on public.films_user_status
for delete
to authenticated
using ((select auth.uid()) = user_id);

create policy films_lists_select
on public.films_lists
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy films_lists_insert
on public.films_lists
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy films_lists_update
on public.films_lists
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy films_lists_delete
on public.films_lists
for delete
to authenticated
using ((select auth.uid()) = user_id);

create policy films_list_items_select
on public.films_list_items
for select
to authenticated
using (
  exists (
    select 1
    from public.films_lists
    where films_lists.id = films_list_items.list_id
      and films_lists.user_id = (select auth.uid())
  )
);

create policy films_list_items_insert
on public.films_list_items
for insert
to authenticated
with check (
  exists (
    select 1
    from public.films_lists
    where films_lists.id = films_list_items.list_id
      and films_lists.user_id = (select auth.uid())
  )
);

create policy films_list_items_update
on public.films_list_items
for update
to authenticated
using (
  exists (
    select 1
    from public.films_lists
    where films_lists.id = films_list_items.list_id
      and films_lists.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.films_lists
    where films_lists.id = films_list_items.list_id
      and films_lists.user_id = (select auth.uid())
  )
);

create policy films_list_items_delete
on public.films_list_items
for delete
to authenticated
using (
  exists (
    select 1
    from public.films_lists
    where films_lists.id = films_list_items.list_id
      and films_lists.user_id = (select auth.uid())
  )
);

revoke all on table public.films_movies from anon, authenticated;
revoke all on table public.films_availability from anon, authenticated;
revoke all on table public.films_daily_suggestions from anon, authenticated;
grant select on table public.films_movies to anon, authenticated;
grant select on table public.films_availability to anon, authenticated;
grant select on table public.films_daily_suggestions to anon, authenticated;

revoke all on table public.films_user_status from anon, authenticated;
revoke all on table public.films_lists from anon, authenticated;
revoke all on table public.films_list_items from anon, authenticated;
grant select, insert, update, delete on table public.films_user_status to authenticated;
grant select, insert, update, delete on table public.films_lists to authenticated;
grant select, insert, update, delete on table public.films_list_items to authenticated;

grant select, insert, update, delete on table public.films_movies to service_role;
grant select, insert, update, delete on table public.films_availability to service_role;
grant select, insert, update, delete on table public.films_daily_suggestions to service_role;
grant select, insert, update, delete on table public.films_user_status to service_role;
grant select, insert, update, delete on table public.films_lists to service_role;
grant select, insert, update, delete on table public.films_list_items to service_role;
