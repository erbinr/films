-- Hogar: que cada miembro pueda leer los estados de los demás, y los índices que faltan.
-- Solo films_*. No borra datos.
--
-- Por qué: la política films_user_status_household_select (0007) consulta films_profiles, pero esa
-- consulta pasa por la RLS de films_profiles, que solo deja ver la fila propia. Resultado: nadie veía
-- los estados del resto del hogar. Una función security definer resuelve los miembros sin esa RLS.

create or replace function public.films_household_members()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id
  from public.films_profiles as p
  where p.household_id is not null
    and p.household_id = (
      select own.household_id from public.films_profiles as own where own.user_id = (select auth.uid())
    )
$$;

revoke all on function public.films_household_members() from public;
revoke execute on function public.films_household_members() from anon;
grant execute on function public.films_household_members() to authenticated;

-- Una sola política SELECT (el advisor avisa de dos permisivas): lo mío y lo del hogar.
drop policy if exists films_user_status_household_select on public.films_user_status;
drop policy if exists films_user_status_select on public.films_user_status;
create policy films_user_status_select
on public.films_user_status
for select
to authenticated
using (
  (select auth.uid()) = user_id
  or user_id in (select public.films_household_members())
);

-- Claves foráneas sin índice (advisor de rendimiento).
create index if not exists films_user_status_movie_id_idx on public.films_user_status (movie_id);
create index if not exists films_daily_suggestions_movie_id_idx on public.films_daily_suggestions (movie_id);
create index if not exists films_availability_changes_movie_id_idx on public.films_availability_changes (movie_id);
create index if not exists films_availability_change_reads_user_id_idx on public.films_availability_change_reads (user_id);

notify pgrst, 'reload schema';
