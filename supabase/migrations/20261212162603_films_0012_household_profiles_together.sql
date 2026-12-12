-- Hogar: nombre y foto de cada miembro, y «la vimos juntos».
-- Solo films_*. Añade columnas y funciones; no borra datos.

alter table public.films_profiles
  add column if not exists display_name text,
  add column if not exists avatar_url text,
  add column if not exists household_can_mark boolean not null default true;

comment on column public.films_profiles.household_can_mark is
  'Si es true, otro miembro del hogar puede marcar como vista una película por esta persona («la vimos juntos»).';

-- Los miembros del hogar se ven entre sí (nombre, foto, permiso). Lo propio, como antes.
drop policy if exists films_profiles_select on public.films_profiles;
create policy films_profiles_select
on public.films_profiles
for select
to authenticated
using (
  (select auth.uid()) = user_id
  or user_id in (select public.films_household_members())
);

-- Marca la película como vista para los miembros elegidos del mismo hogar que lo permitan.
-- No toca su nota ni la fecha si ya la tenían vista. Devuelve a quién se la ha marcado.
create or replace function public.films_mark_watched_together(
  p_movie uuid,
  p_watched_at timestamptz,
  p_members uuid[]
)
returns setof uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Hay que iniciar sesión.';
  end if;
  return query
  insert into public.films_user_status as s (user_id, movie_id, status, watched_at)
  select p.user_id, p_movie, 'watched', coalesce(p_watched_at, now())
  from public.films_profiles as p
  where p.user_id = any (p_members)
    and p.user_id <> (select auth.uid())
    and p.household_can_mark
    and p.user_id in (select public.films_household_members())
  on conflict (user_id, movie_id) do update
    set status = 'watched',
        watched_at = coalesce(s.watched_at, excluded.watched_at)
  returning s.user_id;
end;
$$;

revoke all on function public.films_mark_watched_together(uuid, timestamptz, uuid[]) from public;
revoke execute on function public.films_mark_watched_together(uuid, timestamptz, uuid[]) from anon;
grant execute on function public.films_mark_watched_together(uuid, timestamptz, uuid[]) to authenticated;

notify pgrst, 'reload schema';
