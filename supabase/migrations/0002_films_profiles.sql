-- Perfil mínimo (color de acento) y lectura anónima del catálogo.
-- films_movies, films_availability y films_daily_suggestions ya se pueden leer
-- con el rol anon desde 0001. Este archivo lo deja escrito otra vez, por si
-- esas políticas se tocaron a mano, y crea films_profiles.
-- No abre las tablas por usuario (films_user_status, films_lists, films_list_items,
-- films_profiles) al rol anon.

drop policy if exists films_movies_select on public.films_movies;
create policy films_movies_select
on public.films_movies
for select
to anon, authenticated
using (true);

drop policy if exists films_availability_select on public.films_availability;
create policy films_availability_select
on public.films_availability
for select
to anon, authenticated
using (true);

drop policy if exists films_daily_suggestions_select on public.films_daily_suggestions;
create policy films_daily_suggestions_select
on public.films_daily_suggestions
for select
to anon, authenticated
using (true);

grant select on table public.films_movies to anon, authenticated;
grant select on table public.films_availability to anon, authenticated;
grant select on table public.films_daily_suggestions to anon, authenticated;

create table public.films_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  accent text not null default 'gold',
  updated_at timestamptz not null default now(),
  constraint films_profiles_accent_check check (
    accent in ('gold', 'amber', 'coral', 'rose', 'sage', 'sky', 'violet', 'cream')
  )
);

create trigger films_profiles_touch_updated_at
before update on public.films_profiles
for each row
execute function films_private.touch_updated_at();

alter table public.films_profiles enable row level security;

create policy films_profiles_select
on public.films_profiles
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy films_profiles_insert
on public.films_profiles
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy films_profiles_update
on public.films_profiles
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy films_profiles_delete
on public.films_profiles
for delete
to authenticated
using ((select auth.uid()) = user_id);

revoke all on table public.films_profiles from anon, authenticated;
grant select, insert, update, delete on table public.films_profiles to authenticated;
grant select, insert, update, delete on table public.films_profiles to service_role;
