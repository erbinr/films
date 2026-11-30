-- País, preferencias de casa, hogar, caché de proveedores TMDB e historial de ofertas.
-- Solo añade columnas y tablas. No borra datos.

alter table public.films_movies
  add column if not exists watch_providers jsonb;

comment on column public.films_movies.watch_providers is
  'Caché de TMDB watch/providers.results (todas las regiones) para materializar disponibilidad sin repetir llamadas.';

create table if not exists public.films_households (
  id uuid primary key default gen_random_uuid(),
  join_code text not null unique,
  created_at timestamptz not null default now(),
  constraint films_households_join_code_check check (join_code ~ '^[A-Z0-9]{6}$')
);

alter table public.films_households enable row level security;

alter table public.films_profiles
  add column if not exists country text not null default 'PT',
  add column if not exists hide_horror boolean not null default true,
  add column if not exists min_imdb numeric,
  add column if not exists min_rt integer,
  add column if not exists household_id uuid references public.films_households (id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'films_profiles_country_check'
  ) then
    alter table public.films_profiles
      add constraint films_profiles_country_check check (country ~ '^[A-Z]{2}$');
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'films_profiles_min_imdb_check'
  ) then
    alter table public.films_profiles
      add constraint films_profiles_min_imdb_check check (min_imdb is null or (min_imdb >= 0 and min_imdb <= 10));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'films_profiles_min_rt_check'
  ) then
    alter table public.films_profiles
      add constraint films_profiles_min_rt_check check (min_rt is null or (min_rt >= 0 and min_rt <= 100));
  end if;
end
$$;

create index if not exists films_profiles_household_id_idx on public.films_profiles (household_id);

create table if not exists public.films_region_sync (
  country text primary key,
  status text not null default 'pending',
  checked_at timestamptz,
  movies_done integer not null default 0,
  movies_total integer not null default 0,
  error text,
  constraint films_region_sync_country_check check (country ~ '^[A-Z]{2}$'),
  constraint films_region_sync_status_check check (status in ('pending', 'ready', 'error'))
);

insert into public.films_region_sync (country, status, checked_at, movies_done, movies_total)
values ('PT', 'ready', now(), 0, 0)
on conflict (country) do nothing;

create table if not exists public.films_provider_names (
  slug text primary key,
  name text not null,
  tmdb_id integer
);

create table if not exists public.films_availability_changes (
  id uuid primary key default gen_random_uuid(),
  movie_id uuid not null references public.films_movies (id) on delete cascade,
  country text not null,
  provider text not null,
  type text not null,
  change text not null,
  detected_at timestamptz not null default now(),
  constraint films_availability_changes_country_check check (country ~ '^[A-Z]{2}$'),
  constraint films_availability_changes_change_check check (change in ('arrived', 'left'))
);

create index if not exists films_availability_changes_country_detected_idx
  on public.films_availability_changes (country, detected_at desc);

create table if not exists public.films_availability_change_reads (
  change_id uuid not null references public.films_availability_changes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (change_id, user_id)
);

create index if not exists films_availability_country_idx on public.films_availability (country);

alter table public.films_region_sync enable row level security;
alter table public.films_provider_names enable row level security;
alter table public.films_availability_changes enable row level security;
alter table public.films_availability_change_reads enable row level security;

drop policy if exists films_households_select on public.films_households;
create policy films_households_select
on public.films_households
for select
to authenticated
using (
  id in (select household_id from public.films_profiles where user_id = (select auth.uid()) and household_id is not null)
);

drop policy if exists films_region_sync_select on public.films_region_sync;
create policy films_region_sync_select
on public.films_region_sync
for select
to anon, authenticated
using (true);

drop policy if exists films_provider_names_select on public.films_provider_names;
create policy films_provider_names_select
on public.films_provider_names
for select
to anon, authenticated
using (true);

drop policy if exists films_availability_changes_select on public.films_availability_changes;
create policy films_availability_changes_select
on public.films_availability_changes
for select
to anon, authenticated
using (true);

drop policy if exists films_availability_change_reads_select on public.films_availability_change_reads;
create policy films_availability_change_reads_select
on public.films_availability_change_reads
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists films_availability_change_reads_insert on public.films_availability_change_reads;
create policy films_availability_change_reads_insert
on public.films_availability_change_reads
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists films_user_status_household_select on public.films_user_status;
create policy films_user_status_household_select
on public.films_user_status
for select
to authenticated
using (
  user_id in (
    select p2.user_id
    from public.films_profiles as p1
    join public.films_profiles as p2 on p1.household_id = p2.household_id
    where p1.user_id = (select auth.uid())
      and p1.household_id is not null
  )
);

grant select on table public.films_region_sync to anon, authenticated;
grant select on table public.films_provider_names to anon, authenticated;
grant select on table public.films_availability_changes to anon, authenticated;
grant select, insert on table public.films_availability_change_reads to authenticated;
grant select on table public.films_households to authenticated;

grant select, insert, update, delete on table public.films_households to service_role;
grant select, insert, update, delete on table public.films_region_sync to service_role;
grant select, insert, update, delete on table public.films_provider_names to service_role;
grant select, insert, update, delete on table public.films_availability_changes to service_role;
grant select, insert, update, delete on table public.films_availability_change_reads to service_role;

create or replace function public.films_create_household()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
  code text;
  attempt int := 0;
begin
  if (select auth.uid()) is null then
    raise exception 'Hay que iniciar sesión.';
  end if;
  loop
    attempt := attempt + 1;
    code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    begin
      insert into public.films_households (join_code) values (code) returning id into hid;
      exit;
    exception when unique_violation then
      if attempt > 8 then
        raise exception 'No se pudo crear el código.';
      end if;
    end;
  end loop;
  insert into public.films_profiles (user_id, household_id)
  values ((select auth.uid()), hid)
  on conflict (user_id) do update set household_id = excluded.household_id;
  return json_build_object('household_id', hid, 'join_code', code);
end;
$$;

create or replace function public.films_join_household(code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
  normalized text;
begin
  if (select auth.uid()) is null then
    raise exception 'Hay que iniciar sesión.';
  end if;
  normalized := upper(btrim(code));
  select id into hid from public.films_households where join_code = normalized;
  if hid is null then
    raise exception 'Ese código no es válido.';
  end if;
  insert into public.films_profiles (user_id, household_id)
  values ((select auth.uid()), hid)
  on conflict (user_id) do update set household_id = excluded.household_id;
  return json_build_object('household_id', hid, 'join_code', normalized);
end;
$$;

create or replace function public.films_leave_household()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Hay que iniciar sesión.';
  end if;
  update public.films_profiles set household_id = null where user_id = (select auth.uid());
end;
$$;

revoke all on function public.films_create_household() from public;
revoke all on function public.films_join_household(text) from public;
revoke all on function public.films_leave_household() from public;
grant execute on function public.films_create_household() to authenticated;
grant execute on function public.films_join_household(text) to authenticated;
grant execute on function public.films_leave_household() to authenticated;
